/** The two request styles a model endpoint speaks. */
export type ModelApi = "openai" | "anthropic";

/** US dollars for a million tokens. */
export interface ModelPrices {
	input: number;
	/** Input the provider read from its cache. */
	cached: number;
	output: number;
}

/** The assistant's model and what may be spent on it, as the owner sets them. */
export interface AssistantSettings {
	api: ModelApi;
	/** The address before /chat/completions, or before /v1/messages: empty for Anthropic's own. */
	url: string;
	model: string;
	api_key: string;
	/** Merged into every request; null removes a field. */
	settings: Record<string, unknown>;
	prices: ModelPrices;
	/** US dollars a day, which starts at midnight UTC. */
	limits: { person: number; everyone: number };
}

/** The settings as the owner page gets them: never the key, only how it ends. */
export interface ShownSettings extends Omit<AssistantSettings, "api_key"> {
	configured: boolean;
	key_ending: string;
}

/** What the owner page offers before anything is saved. */
export const DEFAULT_SETTINGS: AssistantSettings = {
	api: "openai",
	url: "https://api.saygm.com/v1",
	model: "deepseek-v4.1-flash-1017",
	api_key: "",
	settings: {},
	prices: { input: 0.3, cached: 0.006, output: 1.2 },
	limits: { person: 0.25, everyone: 10 },
};

const MAX_TEXT = 500;
const MAX_DOLLARS = 100_000;
const KEY_SHOWN = 4;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string =>
	typeof value === "string" && value.length <= MAX_TEXT;
const isDollars = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_DOLLARS;

const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);

function urlProblem(value: string): string | null {
	const url = URL.canParse(value) ? new URL(value) : undefined;
	const secure = url?.protocol === "https:";
	const local = url?.protocol === "http:" && LOCAL.has(url.hostname);
	return secure || local ? null : "url must be an https address";
}

function amountsProblem(name: string, value: unknown, fields: string[]): string | null {
	const amounts = isObject(value) ? value : {};
	const wrong = fields.find((field) => !isDollars(amounts[field]));
	return wrong === undefined ? null : `${name}.${wrong} must be an amount in US dollars`;
}

function endpointProblem(value: Record<string, unknown>): string | null {
	if (value.api !== "openai" && value.api !== "anthropic") return "api must be openai or anthropic";
	if (!isText(value.model) || value.model === "") return "model must name a model";
	if (!isText(value.url)) return "url must be an address";
	return value.api === "anthropic" && value.url === "" ? null : urlProblem(value.url);
}

/** What is wrong with settings the owner page sent, or null. */
export function settingsProblem(value: Record<string, unknown>): string | null {
	const wrong = endpointProblem(value);
	if (wrong !== null) return wrong;
	if (!isText(value.api_key)) return "api_key must be text";
	if (!isObject(value.settings)) return "settings must be a JSON object";
	return (
		amountsProblem("prices", value.prices, ["input", "cached", "output"]) ??
		amountsProblem("limits", value.limits, ["person", "everyone"])
	);
}

/**
 * The settings to save. An empty key keeps the saved one, which is only ever sent to the endpoint
 * it was entered for. Answers what is wrong when there is no key to use.
 */
export function withKey(
	next: AssistantSettings,
	saved: AssistantSettings | null,
): AssistantSettings | string {
	if (next.api_key !== "") return next;
	if (saved === null) return "Enter the API key";
	if (saved.api !== next.api || saved.url !== next.url)
		return "Enter the API key again: the saved one is for another endpoint";
	return { ...next, api_key: saved.api_key };
}

export function shownSettings(saved: AssistantSettings | null): ShownSettings {
	const { api_key: key, ...shown } = saved ?? DEFAULT_SETTINGS;
	const ending = key.length > 2 * KEY_SHOWN ? key.slice(-KEY_SHOWN) : "";
	return { ...shown, configured: saved !== null, key_ending: ending };
}

const MILLION = 1_000_000;

export interface TokensUsed {
	/** Input tokens the provider did not read from its cache. */
	input: number;
	cached: number;
	output: number;
}

/** What the tokens cost, in millionths of a US dollar. */
export const costOf = (used: TokensUsed, prices: ModelPrices): number =>
	Math.ceil(used.input * prices.input + used.cached * prices.cached + used.output * prices.output);

export const micros = (dollars: number): number => Math.round(dollars * MILLION);
