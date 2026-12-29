import {
	type AssistantSettings,
	checkModel,
	settingsProblem,
	shownSettings,
	withKey,
} from "@openware/platform/assistant";
import { type CreditsPerMonth, creditsProblem, DEFAULT_CREDITS } from "@openware/platform/credits";
import { errorResponse, HttpError, json, readJson } from "./http.ts";

/** A change by the owner reaches every running Worker within this time. */
const KEPT_MS = 30_000;

/** The R2 calls the settings need. */
export interface SettingsBucket {
	get(key: string): Promise<{ body: ReadableStream } | null>;
	put(key: string, value: Uint8Array<ArrayBuffer>): Promise<unknown>;
	delete(key: string): Promise<unknown>;
}

/**
 * Something the owner sets while the service runs: an object in a bucket of its own. No database
 * backup holds it, as the assistant's has a key.
 */
export class OwnerSetting<T> {
	private readonly bucket: SettingsBucket;
	private readonly key: string;
	private kept: { at: number; value: T | null } | undefined;

	constructor(bucket: SettingsBucket, name: string) {
		this.bucket = bucket;
		this.key = `config/${name}.json`;
	}

	async read(): Promise<T | null> {
		const object = await this.bucket.get(this.key);
		return object === null ? null : ((await new Response(object.body).json()) as T);
	}

	/** The setting as it was at most KEPT_MS ago. */
	async current(): Promise<T | null> {
		if (this.kept === undefined || Date.now() - this.kept.at > KEPT_MS)
			this.kept = { at: Date.now(), value: await this.read() };
		return this.kept.value;
	}

	async save(value: T): Promise<void> {
		await this.bucket.put(this.key, new TextEncoder().encode(JSON.stringify(value)));
		this.kept = undefined;
	}

	async remove(): Promise<void> {
		await this.bucket.delete(this.key);
		this.kept = undefined;
	}
}

/** What the owner sets: the assistant's model, and the credits each plan gets a month. */
export interface OwnerConfig {
	assistant: OwnerSetting<AssistantSettings>;
	credits: OwnerSetting<CreditsPerMonth>;
}

export const ownerConfig = (bucket: SettingsBucket): OwnerConfig => ({
	assistant: new OwnerSetting(bucket, "assistant"),
	credits: new OwnerSetting(bucket, "credits"),
});

const refused = (message: string) => new HttpError(400, "INVALID_REQUEST", message);

async function saveAssistant({ assistant }: OwnerConfig, request: Request): Promise<void> {
	const body = await readJson(request);
	const wrong = settingsProblem(body);
	if (wrong !== null) throw refused(wrong);
	const { api, url, model, api_key, settings, prices } = body as unknown as AssistantSettings;
	const next = withKey({ api, url, model, api_key, settings, prices }, await assistant.read());
	if (typeof next === "string") throw refused(next);
	const failed = await checkModel(next);
	if (failed !== null) throw refused(failed);
	await assistant.save(next);
}

async function saveCredits({ credits }: OwnerConfig, request: Request): Promise<void> {
	const body = await readJson(request);
	const wrong = creditsProblem(body);
	if (wrong !== null) throw refused(wrong);
	const { free, openware } = body as unknown as CreditsPerMonth;
	await credits.save({ free, openware });
}

type Act = (config: OwnerConfig, request: Request) => Promise<unknown>;

const shownAssistant: Act = async ({ assistant }) => ({
	assistant: shownSettings(await assistant.read()),
});
const shownCredits: Act = async ({ credits }) => ({
	credits: (await credits.read()) ?? DEFAULT_CREDITS,
});

/** GET shows a setting, PUT checks and saves it, and DELETE switches the assistant off. */
const ACTS: Record<string, Act> = {
	"GET /internal/assistant": shownAssistant,
	"PUT /internal/assistant": async (config, request) => {
		await saveAssistant(config, request);
		return shownAssistant(config, request);
	},
	"DELETE /internal/assistant": async (config, request) => {
		await config.assistant.remove();
		return shownAssistant(config, request);
	},
	"GET /internal/credits": shownCredits,
	"PUT /internal/credits": async (config, request) => {
		await saveCredits(config, request);
		return shownCredits(config, request);
	},
};

export const isConfigPath = (path: string): boolean => path.startsWith("/internal/");

/**
 * The owner's side of the settings. Only the release service calls this, through its service
 * binding, for requests that carry the owner's token: the accounts Worker has no address of its
 * own, and the site forwards nothing but /api/.
 */
export async function handleConfig(config: OwnerConfig, request: Request): Promise<Response> {
	try {
		const act = ACTS[`${request.method} ${new URL(request.url).pathname}`];
		if (act === undefined) throw new HttpError(404, "NOT_FOUND", "No such setting");
		return json(200, await act(config, request));
	} catch (error) {
		if (error instanceof HttpError) return errorResponse(error);
		throw error;
	}
}
