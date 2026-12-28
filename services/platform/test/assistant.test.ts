import { ReadableStream as NodeStream } from "node:stream/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type AssistantSettings,
	askModel,
	checkModel,
	costOf,
	DEFAULT_SETTINGS,
	type Message,
	type ModelEvent,
	mostUsed,
	settingsProblem,
	shownSettings,
	withKey,
} from "../src/assistant/index.ts";

const SETTINGS: AssistantSettings = { ...DEFAULT_SETTINGS, api_key: "sk-secret-1234567890" };
const ANTHROPIC: AssistantSettings = { ...SETTINGS, api: "anthropic", url: "https://api.test/" };
const TOOLS = [{ name: "run", description: "Runs", parameters: { type: "object" } }];

const sent: { url: string; init: RequestInit; body: Record<string, unknown> }[] = [];

/** Answers with the events, split at places no event ends, as a network does. */
function answerWith(events: unknown[], status = 200): void {
	const text = events.map((event) => `event: x\r\ndata: ${JSON.stringify(event)}\r\n\r\n`).join("");
	const bytes = new TextEncoder().encode(`: keep-alive\n\n${text}data: [DONE]\n\n`);
	vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
		sent.push({ url, init, body: JSON.parse(String(init.body)) });
		const pieces = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, index) =>
			bytes.slice(index * 7, index * 7 + 7),
		);
		return new Response(NodeStream.from(pieces) as ReadableStream, { status });
	});
}

async function ask(settings: AssistantSettings, messages: Message[]) {
	const events: ModelEvent[] = [];
	for await (const event of await askModel(settings, {
		system: "Be brief",
		messages,
		tools: TOOLS,
	}))
		events.push(event);
	const done = events.at(-1);
	if (done?.type !== "done") throw new Error("no answer");
	return { events, done };
}

afterEach(() => {
	sent.length = 0;
	vi.unstubAllGlobals();
});

const delta = (held: object, finish: string | null = null) => ({
	choices: [{ delta: held, finish_reason: finish }],
});
const USAGE = {
	prompt_tokens: 100,
	completion_tokens: 9,
	prompt_tokens_details: { cached_tokens: 60 },
};

describe("the chat completions style", () => {
	it("streams text, puts split calls together and gives thinking back as it came", async () => {
		answerWith([
			delta({ reasoning_content: "Hm" }),
			delta({ reasoning_content: "m" }),
			delta({ content: "Sn\u00e4kes " }),
			delta({ content: "now" }),
			delta({ tool_calls: [{ index: 0, id: "a", function: { name: "run", arguments: '{"st' } }] }),
			delta({ tool_calls: [{ index: 0, function: { arguments: 'eps":[1]}' } }] }),
			delta({ tool_calls: [{ index: 1, id: "b", function: { name: "run", arguments: "{oops" } }] }),
			delta({}, "tool_calls"),
			{ choices: [], usage: USAGE },
		]);
		const { events, done } = await ask(SETTINGS, [{ role: "user", text: "Hi" }]);
		expect(events.flatMap((event) => (event.type === "text" ? [event.text] : []))).toEqual([
			"Sn\u00e4kes ",
			"now",
		]);
		expect(done.message.calls[0]).toEqual({ id: "a", name: "run", args: { steps: [1] } });
		expect(done.message.calls[1]).toMatchObject({ id: "b", args: {}, problem: expect.any(String) });
		expect(done.used).toEqual({ input: 40, cached: 60, output: 9 });
		expect(sent[0]?.url).toBe("https://api.saygm.com/v1/chat/completions");
		expect(sent[0]?.init.headers).toMatchObject({ Authorization: "Bearer sk-secret-1234567890" });
		expect(sent[0]?.body).toMatchObject({ model: "deepseek-v4.1-flash-1017", stream: true });

		answerWith([delta({ content: "ok" }, "stop")]);
		await ask(SETTINGS, [
			{ role: "user", text: "Hi" },
			done.message,
			{ role: "tool", id: "a", text: "Done." },
			{ role: "tool", id: "b", text: "No", failed: true },
		]);
		expect((sent[1]?.body.messages as unknown[] | undefined)?.slice(2)).toEqual([
			{
				role: "assistant",
				content: "Sn\u00e4kes now",
				reasoning_content: "Hmm",
				tool_calls: [
					{ id: "a", type: "function", function: { name: "run", arguments: '{"steps":[1]}' } },
					{ id: "b", type: "function", function: { name: "run", arguments: "{}" } },
				],
			},
			{ role: "tool", tool_call_id: "a", content: "Done." },
			{ role: "tool", tool_call_id: "b", content: "No" },
		]);
	});

	it("estimates the tokens when the provider does not count them", async () => {
		answerWith([delta({ content: "x".repeat(400) }, "length")]);
		const { done } = await ask(SETTINGS, [{ role: "user", text: "Hi" }]);
		expect(done.used.output).toBe(100);
		expect(done.used.input).toBeGreaterThan(10);
		expect(done.cut).toBe(true);
	});

	it("knows the most a request can use, by the limit it sends with it", async () => {
		const asked = { system: "Be brief", messages: [], tools: [] };
		const bytes = new TextEncoder().encode(JSON.stringify(asked)).length;
		expect(mostUsed(SETTINGS, asked)).toEqual({ input: bytes, cached: 0, output: 16_000 });
		answerWith([delta({ content: "Hi" }, "stop")]);
		await ask(SETTINGS, [{ role: "user", text: "Hi" }]);
		expect(sent.at(-1)?.body.max_tokens).toBe(16_000);
		for (const settings of [{ max_tokens: 500 }, { max_tokens: null, max_completion_tokens: 500 }])
			expect(mostUsed({ ...SETTINGS, settings }, asked).output).toBe(500);
	});

	it("refuses an answer that breaks off or reports an error", async () => {
		answerWith([delta({ content: "Sn" })]);
		await expect(ask(SETTINGS, [{ role: "user", text: "Hi" }])).rejects.toThrow("broke off");
		answerWith([{ error: { message: "Overloaded" } }]);
		await expect(ask(SETTINGS, [{ role: "user", text: "Hi" }])).rejects.toThrow("Overloaded");
	});

	it("asks for quick answers, unless the owner's settings say otherwise", async () => {
		const answer = [delta({ content: "Hi" }, "stop")];
		const body = async (change: Partial<AssistantSettings>) => {
			answerWith(answer);
			await ask({ ...SETTINGS, ...change }, [{ role: "user", text: "Hi" }]);
			const last = sent.at(-1);
			return [last?.body.reasoning_effort, new Headers(last?.init.headers).get("X-GM-Routing")];
		};
		expect(await body({})).toEqual(["low", "fastest"]);
		expect(await body({ settings: { reasoning_effort: "high" } })).toEqual(["high", "fastest"]);
		expect(await body({ settings: { reasoning_effort: null } })).toEqual([undefined, "fastest"]);
		expect(await body({ settings: { thinking: { type: "disabled" } } })).toEqual([
			undefined,
			"fastest",
		]);
		expect(await body({ model: "other", url: "https://api.test/v1" })).toEqual([undefined, null]);
	});

	it("merges the owner's request settings, where null removes a field", async () => {
		answerWith([delta({ content: "ok" }, "stop")]);
		const settings = { thinking: { type: "disabled" }, stream_options: null };
		await ask({ ...SETTINGS, settings }, [{ role: "user", text: "Hi" }]);
		expect(sent[0]?.body.thinking).toEqual({ type: "disabled" });
		expect(sent[0]?.body).not.toHaveProperty("stream_options");
	});
});

describe("the Anthropic style", () => {
	it("streams text and calls, and gives signed thinking back", async () => {
		const start = (index: number, content_block: object) => ({
			type: "content_block_start",
			index,
			content_block,
		});
		const more = (index: number, held: object) => ({
			type: "content_block_delta",
			index,
			delta: held,
		});
		answerWith([
			{
				type: "message_start",
				message: {
					usage: { input_tokens: 5, cache_read_input_tokens: 70, cache_creation_input_tokens: 20 },
				},
			},
			start(0, { type: "thinking", thinking: "" }),
			more(0, { type: "thinking_delta", thinking: "Hmm" }),
			more(0, { type: "signature_delta", signature: "sig" }),
			start(1, { type: "text", text: "" }),
			more(1, { type: "text_delta", text: "Right" }),
			start(2, { type: "tool_use", id: "t", name: "run", input: {} }),
			more(2, { type: "input_json_delta", partial_json: '{"a":' }),
			more(2, { type: "input_json_delta", partial_json: "1}" }),
			{ type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 12 } },
			{ type: "message_stop" },
		]);
		const { done } = await ask(ANTHROPIC, [{ role: "user", text: "Hi" }]);
		expect(done.message).toMatchObject({
			text: "Right",
			calls: [{ id: "t", name: "run", args: { a: 1 } }],
		});
		expect(done.used).toEqual({ input: 25, cached: 70, output: 12 });
		expect(sent[0]?.url).toBe("https://api.test/v1/messages");
		expect(sent[0]?.init.headers).toMatchObject({ "x-api-key": SETTINGS.api_key });

		answerWith([
			{ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 1 } },
		]);
		await ask(ANTHROPIC, [
			{ role: "user", text: "Hi" },
			done.message,
			{ role: "tool", id: "t", text: "No", failed: true },
			{ role: "user", text: "Go on" },
		]);
		const turns = sent[1]?.body.messages as { role: string; content: unknown[] }[];
		expect(turns.map((turn) => turn.role)).toEqual(["user", "assistant", "user"]);
		expect(turns[1]?.content[0]).toEqual({ type: "thinking", thinking: "Hmm", signature: "sig" });
		expect(turns[2]?.content).toEqual([
			{ type: "tool_result", tool_use_id: "t", content: "No", is_error: true },
			{ type: "text", text: "Go on" },
		]);
	});

	it("leaves out thinking that came from the other style", async () => {
		answerWith([
			{ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 1 } },
		]);
		const thinking = { api: "openai" as const, content: { reasoning_content: "Hmm" } };
		await ask(ANTHROPIC, [
			{ role: "user", text: "Hi" },
			{ role: "assistant", text: "Yes", calls: [], thinking },
			{ role: "user", text: "Go on" },
		]);
		expect(JSON.stringify(sent[0]?.body)).not.toContain("Hmm");
	});
});

describe("checking a model", () => {
	it("passes a model that calls the tool, and says what is wrong with any other", async () => {
		answerWith([
			delta({ tool_calls: [{ index: 0, id: "a", function: { name: "ready" } }] }, "tool_calls"),
		]);
		expect(await checkModel(SETTINGS)).toBeNull();
		answerWith([delta({ content: "Ready!" }, "stop")]);
		expect(await checkModel(SETTINGS)).toContain("needs a model that calls tools");
	});

	it("never repeats the key an endpoint echoes", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({ error: { message: `Bad key ${SETTINGS.api_key}` } }, { status: 401 }),
		);
		expect(await checkModel(SETTINGS)).toBe("The endpoint answered 401: Bad key (key)");
	});
});

describe("the settings", () => {
	it("are refused with what is wrong", () => {
		const given = (change: object) => settingsProblem({ ...SETTINGS, ...change });
		expect(given({})).toBeNull();
		expect(given({ url: "http://127.0.0.1:4179/model" })).toBeNull();
		expect(given({ url: "http://api.test" })).toBe("url must be an https address");
		expect(given({ api: "other" })).toContain("api");
		expect(given({ model: "" })).toContain("model");
		expect(given({ settings: [] })).toContain("settings");
		expect(given({ prices: { input: 1, cached: -1, output: 1 } })).toContain("prices.cached");
	});

	it("keep a saved key only for the endpoint it was entered for", () => {
		const next = { ...SETTINGS, api_key: "", model: "other" };
		expect(withKey(next, SETTINGS)).toMatchObject({ model: "other", api_key: SETTINGS.api_key });
		expect(withKey({ ...next, url: "https://evil.test" }, SETTINGS)).toContain("again");
		expect(withKey(next, null)).toBe("Enter the API key");
	});

	it("are shown without the key", () => {
		expect(shownSettings(SETTINGS)).toMatchObject({ configured: true, key_ending: "7890" });
		expect(JSON.stringify(shownSettings(SETTINGS))).not.toContain("sk-secret");
		expect(shownSettings(null)).toMatchObject({ configured: false, key_ending: "" });
	});

	it("price tokens in millionths of a dollar", () => {
		expect(costOf({ input: 1000, cached: 1000, output: 100 }, SETTINGS.prices)).toBe(426);
	});
});
