import { readFileSync } from "node:fs";
import type { AssistantSettings } from "../../services/platform/src/assistant/index.ts";

/** The lines of .env.local as names and values, none when there is no such file. */
function written(): Record<string, string> {
	let text = "";
	try {
		text = readFileSync(new URL(".env.local", import.meta.url), "utf8");
	} catch {
		return {};
	}
	const lines = text.split("\n").filter((line) => /^\w+=/.test(line));
	return Object.fromEntries(
		lines.map((line) => [
			line.slice(0, line.indexOf("=")),
			line.slice(line.indexOf("=") + 1).trim(),
		]),
	);
}

/** The models to try. None without a key, and the requests are then skipped. */
export function models(): AssistantSettings[] {
	const {
		ASSISTANT_API,
		ASSISTANT_URL = "",
		ASSISTANT_MODELS = "",
		ASSISTANT_KEY = "",
	} = written();
	if (ASSISTANT_KEY === "") return [];
	return ASSISTANT_MODELS.split(",").map((name) => ({
		api: ASSISTANT_API === "anthropic" ? "anthropic" : "openai",
		url: ASSISTANT_URL,
		model: name.trim(),
		api_key: ASSISTANT_KEY,
		settings: {},
		prices: { input: 0, cached: 0, output: 0 },
	}));
}
