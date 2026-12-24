import {
	type AssistantSettings,
	checkModel,
	settingsProblem,
	shownSettings,
	withKey,
} from "@openware/platform/assistant";
import type { FileBucket } from "./context.ts";
import { errorResponse, HttpError, json, readJson } from "./http.ts";

/** Beside the user files, which are all under users/. */
const SETTINGS_KEY = "config/assistant.json";
/** A change by the owner reaches every running Worker within this time. */
const KEPT_MS = 30_000;

/** The assistant's settings, kept in the accounts bucket so that no database backup holds the key. */
export class AssistantConfig {
	private readonly bucket: FileBucket;
	private kept: { at: number; settings: AssistantSettings | null } | undefined;

	constructor(bucket: FileBucket) {
		this.bucket = bucket;
	}

	async read(): Promise<AssistantSettings | null> {
		const object = await this.bucket.get(SETTINGS_KEY);
		return object === null ? null : ((await new Response(object.body).json()) as AssistantSettings);
	}

	/** The settings as they were at most KEPT_MS ago. */
	async current(): Promise<AssistantSettings | null> {
		if (this.kept === undefined || Date.now() - this.kept.at > KEPT_MS)
			this.kept = { at: Date.now(), settings: await this.read() };
		return this.kept.settings;
	}

	async save(settings: AssistantSettings): Promise<void> {
		await this.bucket.put(SETTINGS_KEY, new TextEncoder().encode(JSON.stringify(settings)));
		this.kept = undefined;
	}

	async remove(): Promise<void> {
		await this.bucket.delete(SETTINGS_KEY);
		this.kept = undefined;
	}
}

const refused = (message: string) => new HttpError(400, "INVALID_REQUEST", message);

async function save(config: AssistantConfig, request: Request): Promise<Response> {
	const body = await readJson(request);
	const wrong = settingsProblem(body);
	if (wrong !== null) throw refused(wrong);
	const { api, url, model, api_key, settings, prices, limits } =
		body as unknown as AssistantSettings;
	const next = withKey({ api, url, model, api_key, settings, prices, limits }, await config.read());
	if (typeof next === "string") throw refused(next);
	const failed = await checkModel(next);
	if (failed !== null) throw refused(failed);
	await config.save(next);
	return json(200, { assistant: shownSettings(next) });
}

/**
 * The owner's side of the settings: GET reads them without the key, PUT checks the model with one
 * short request and saves them, and DELETE switches the assistant off. Only the release service
 * calls this, through its service binding, for requests that carry the owner's token: the accounts
 * Worker has no address of its own, and the site forwards nothing but /api/.
 */
export async function handleConfig(config: AssistantConfig, request: Request): Promise<Response> {
	try {
		if (request.method === "PUT") return await save(config, request);
		if (request.method === "DELETE") await config.remove();
		return json(200, { assistant: shownSettings(await config.read()) });
	} catch (error) {
		if (error instanceof HttpError) return errorResponse(error);
		throw error;
	}
}
