import { anthropicBody, anthropicEvents } from "./anthropic.ts";
import type { Message, ModelEvent, ModelTool } from "./messages.ts";
import { openaiBody, openaiEvents } from "./openai.ts";
import { type AssistantSettings, MAX_TOKENS, type TokensUsed } from "./settings.ts";

export interface Asked {
	system: string;
	messages: Message[];
	tools: ModelTool[];
}

/** The endpoint refused the request or could not be reached. The message holds no key. */
export class ModelError extends Error {
	/** The HTTP status, or 0 when there was no answer. */
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

const ANTHROPIC_URL = "https://api.anthropic.com";
const MAX_PROBLEM = 300;
const CHARACTERS_PER_TOKEN = 4;

const tokensIn = (text: string) => Math.ceil(text.length / CHARACTERS_PER_TOKEN);

/** What a request costs when the provider does not say. */
export const estimateUsed = (asked: Asked, output: string): TokensUsed => ({
	input: tokensIn(JSON.stringify(asked)),
	cached: 0,
	output: tokensIn(output),
});

/** The most a request can use: no token is shorter than a byte, and the answer has its limit. */
export function mostUsed({ settings }: AssistantSettings, asked: Asked): TokensUsed {
	const longest = Number(settings.max_tokens ?? settings.max_completion_tokens);
	return {
		input: new TextEncoder().encode(JSON.stringify(asked)).length,
		cached: 0,
		output: longest > 0 ? longest : MAX_TOKENS,
	};
}

/** The provider the owner uses sends a request to the cheapest of its hosts unless asked for the quickest. */
const QUICKEST: Record<string, Record<string, string>> = {
	"api.saygm.com": { "X-GM-Routing": "fastest" },
};

/**
 * A request to the assistant takes many short answers, and a DeepSeek model thinks at length before
 * each unless told otherwise. The owner's own settings come after this.
 */
const quickBody = ({ model, settings }: AssistantSettings): Record<string, unknown> =>
	/(^|\/)deepseek/i.test(model) && !("thinking" in settings) ? { reasoning_effort: "low" } : {};

function requestFor(settings: AssistantSettings, asked: Asked): { url: string; init: RequestInit } {
	const { system, messages, tools } = asked;
	const base = (settings.url || ANTHROPIC_URL).replace(/\/+$/, "");
	const openai = settings.api === "openai";
	const made = openai
		? openaiBody(system, messages, tools)
		: anthropicBody(system, messages, tools);
	const body = {
		model: settings.model,
		...made,
		...(openai ? quickBody(settings) : {}),
		...settings.settings,
	};
	const kept = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null));
	const key = settings.api_key;
	return {
		url: openai ? `${base}/chat/completions` : `${base}/v1/messages`,
		init: {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...QUICKEST[new URL(base).hostname],
				...(openai
					? { Authorization: `Bearer ${key}` }
					: { "x-api-key": key, "anthropic-version": "2023-06-01" }),
			},
			body: JSON.stringify(kept),
			// A key goes to the address it was entered for and nowhere that address points to.
			redirect: "manual",
		},
	};
}

/** What a refusal says, as far as it is JSON with a message in it. */
async function refusal(response: Response, key: string): Promise<string> {
	const text = await response.text().catch(() => "");
	let said = text;
	try {
		const { error } = JSON.parse(text) as { error?: string | { message?: string } };
		said = (typeof error === "string" ? error : error?.message) ?? text;
	} catch {
		// not JSON: said as it is
	}
	const plain = key === "" ? said : said.replaceAll(key, "(key)");
	return plain.replace(/\s+/g, " ").slice(0, MAX_PROBLEM);
}

/**
 * Sends the conversation to the model. Resolves with its answer as it arrives, or rejects with a
 * ModelError when the endpoint does not take the request.
 */
export async function askModel(
	settings: AssistantSettings,
	asked: Asked,
	signal?: AbortSignal,
): Promise<AsyncGenerator<ModelEvent>> {
	const { url, init } = requestFor(settings, asked);
	const response = await fetch(url, signal === undefined ? init : { ...init, signal }).catch(
		(error: unknown) => {
			throw new ModelError(0, `The endpoint did not answer: ${(error as Error).message}`);
		},
	);
	if (!response.ok || response.body === null) {
		const said = await refusal(response, settings.api_key);
		throw new ModelError(
			response.status,
			`The endpoint answered ${response.status}${said === "" ? "" : `: ${said}`}`,
		);
	}
	const events = settings.api === "openai" ? openaiEvents : anthropicEvents;
	return events(response.body, (output) => estimateUsed(asked, output));
}

/** Shorter than the owner page waits for a change. */
const CHECK_MS = 45_000;

const CHECK: Asked = {
	system: "You check that a connection works.",
	messages: [{ role: "user", text: "Call the tool ready." }],
	tools: [
		{
			name: "ready",
			description: "Says that the connection works",
			parameters: { type: "object", properties: {} },
		},
	],
};

/** Asks the model for one short answer. Resolves with what is wrong, or null once it called a tool. */
export async function checkModel(settings: AssistantSettings): Promise<string | null> {
	try {
		const signal = AbortSignal.timeout(CHECK_MS);
		for await (const event of await askModel(settings, CHECK, signal)) {
			if (event.type === "done" && event.message.calls.length === 0)
				return "The model answered but did not call the tool it was asked to. The assistant needs a model that calls tools";
		}
		return null;
	} catch (error) {
		return (error as Error).message;
	}
}
