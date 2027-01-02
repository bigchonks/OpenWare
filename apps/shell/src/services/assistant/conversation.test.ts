import type { AssistantMessage, Message, ToolCall } from "@openware/platform/assistant";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api.ts";
import { Conversation, type Services } from "./conversation.ts";
import type { OpenDocument } from "./documents.ts";

vi.mock("../../releases.ts", () => ({
	releases: { find: () => ({ name: "Press" }), tools: () => [{ id: "press", name: "Press" }] },
}));

const LETTER: OpenDocument = {
	id: "mine",
	app: { id: "press", name: "Press" },
	title: "Letter",
	ask: async () => async () => "",
};

type Reply = Partial<AssistantMessage> | ApiError | "hang";
let replies: Reply[];
const seen: Message[][] = [];
const kept = new Map<string, string>();
const storage = {
	getItem: (key: string) => kept.get(key) ?? null,
	setItem: (key: string, value: string) => void kept.set(key, value),
	removeItem: (key: string) => void kept.delete(key),
};

const services = (change: Partial<Services> = {}): Services => ({
	ask: async (messages, signal, onText) => {
		seen.push(structuredClone([...messages]));
		const reply = replies.shift() ?? { text: "ok" };
		if (reply === "hang")
			return new Promise((_, reject) => {
				signal.addEventListener("abort", () => reject(signal.reason));
			});
		if (reply instanceof ApiError) throw reply;
		const message = { role: "assistant" as const, text: "", calls: [], ...reply };
		if (message.text !== "") onText(message.text);
		return { message, cut: false };
	},
	carryOut: async (call) => `did ${call.name}`,
	look: async () => "",
	shown: () => undefined,
	storage,
	...change,
});

const call = (id: string, name = "state"): ToolCall => ({ id, name, args: {} });
const idle = (conversation: Conversation) =>
	vi.waitFor(() => expect(conversation.working()).toBe(false));

beforeEach(() => {
	replies = [];
	seen.length = 0;
	kept.clear();
});

it("sends the document on screen with the request, and its app's commands once", async () => {
	const told: string[][] = [];
	const look: Services["look"] = async (document, work) => {
		told.push([...work.told]);
		return work.told.has("press") ? "1: Hi" : `What ${document.app.name} can do: all\n1: Hi`;
	};
	const conversation = new Conversation(services({ shown: () => LETTER, look }));
	conversation.send("Fix it", []);
	await idle(conversation);
	expect(seen[0]?.[0]?.text).toMatch(
		/^Fix it\n\n\(On screen: [\s\S]*\)\n\nWhat Press can do: all\n1: Hi$/,
	);
	conversation.send("And now?", []);
	await idle(conversation);
	expect(seen[1]?.at(-1)?.text).toMatch(/\)\n\n1: Hi$/);
	expect(told).toEqual([[], ["press"]]);
});

it("does what the model calls for until it answers, and keeps what it wrote", async () => {
	replies = [{ text: "Let me look.", calls: [call("a"), call("b", "run")] }, { text: "All done." }];
	const conversation = new Conversation(services({ shown: () => LETTER }));
	conversation.send("Fix it", []);
	expect(conversation.moved()).toBe(true);
	await idle(conversation);
	expect(conversation.turns[0]).toMatchObject({
		request: "Fix it",
		state: "done",
		parts: [
			{ kind: "text", text: "Let me look." },
			{ kind: "text", text: "All done." },
		],
	});
	expect(seen[0]?.[0]?.text).toContain('On screen: document mine, "Letter", in the app press.');
	expect(seen[1]?.slice(2)).toEqual([
		{ role: "tool", id: "a", text: "did state" },
		{ role: "tool", id: "b", text: "did run" },
	]);
});

it("says one thing at a time while it works, and nothing of a step that failed", async () => {
	replies = [{ calls: [call("a"), call("b", "run")] }, { text: "Done." }];
	const said: (string | undefined)[] = [];
	const conversation: Conversation = new Conversation(
		services({
			shown: () => LETTER,
			carryOut: async () => {
				said.push(conversation.turns[0]?.doing);
				throw new Error("Select some text first");
			},
		}),
	);
	conversation.send("Fix it", []);
	expect(conversation.turns[0]?.doing).toBe("Thinking");
	await idle(conversation);
	expect(said).toEqual(["Working in Press", "Working in Press"]);
	expect(conversation.turns[0]?.parts).toEqual([{ kind: "text", text: "Done." }]);
	expect(conversation.turns[0]?.doing).toBe("");
});

it("says that it is done when the model ends without a word", async () => {
	replies = [{ calls: [call("a")] }, {}];
	const conversation = new Conversation(services());
	conversation.send("Go", []);
	await idle(conversation);
	expect(conversation.turns[0]?.parts).toEqual([{ kind: "text", text: "Done." }]);
});

it("tells the model of a problem and goes on", async () => {
	replies = [{ calls: [call("a")] }, { text: "I could not." }];
	const carryOut = async () => Promise.reject(new Error("Select some text first"));
	const conversation = new Conversation(services({ carryOut }));
	conversation.send("Go", []);
	await idle(conversation);
	expect(seen[1]?.at(-1)).toEqual({
		role: "tool",
		id: "a",
		text: "Select some text first",
		failed: true,
	});
	expect(conversation.turns[0]?.state).toBe("done");
});

it("asks the person once for each kind of thing in a request", async () => {
	replies = [{ calls: [call("a", "run"), call("b", "run")] }, { text: "Left it." }];
	const answers: boolean[] = [];
	const consent = { kind: "remove" as const, question: (title: string) => `Remove from ${title}?` };
	const conversation = new Conversation(
		services({
			shown: () => LETTER,
			carryOut: async (_, work) => {
				answers.push(await work.allowed(consent, LETTER));
				return "ok";
			},
		}),
	);
	conversation.send("Clear it", []);
	const question = () => conversation.turns[0]?.parts.find((part) => part.kind === "question");
	await vi.waitFor(() => expect(question()?.text).toBe("Remove from Letter?"));
	conversation.answer(question()?.id ?? 0, false);
	await idle(conversation);
	expect(answers).toEqual([false, false]);
	expect(question()?.answer).toBe("declined");
});

it("stops at once, and the next request has an answer for every call", async () => {
	replies = [{ calls: [call("a"), call("b")] }, { text: "Hello again." }];
	const carryOut = () => new Promise<string>(() => {});
	const conversation = new Conversation(services({ carryOut }));
	conversation.send("Go", []);
	await vi.waitFor(() => expect(conversation.turns[0]?.parts).toHaveLength(0));
	await vi.waitFor(() => expect(conversation.turns[0]?.doing).toMatch(/^Working/));
	conversation.stop();
	expect(conversation.working()).toBe(false);
	expect(conversation.turns[0]).toMatchObject({ state: "stopped", parts: [] });
	conversation.send("Hello", []);
	await idle(conversation);
	const history = seen.at(-1) ?? [];
	expect(history.map((message) => message.role)).toEqual([
		"user",
		"assistant",
		"tool",
		"tool",
		"user",
	]);
	expect(conversation.turns[1]?.state).toBe("done");
});

it("offers to try again after a failure, and not once the credits are used", async () => {
	replies = [new ApiError(502, "UNAVAILABLE", "The assistant is busy"), { text: "Here." }];
	const conversation = new Conversation(services());
	conversation.send("Go", []);
	await idle(conversation);
	expect(conversation.turns[0]).toMatchObject({
		state: "failed",
		problem: "The assistant is busy",
		final: false,
	});
	conversation.retry();
	await idle(conversation);
	expect(conversation.turns[0]).toMatchObject({ state: "done", problem: "" });
	replies = [new ApiError(429, "OUT_OF_CREDITS", "You get new ones on 24 January")];
	conversation.send("More", []);
	await idle(conversation);
	expect(conversation.turns[1]?.final).toBe(true);
});

it("comes back after a reload, stopped, and is forgotten when cleared", async () => {
	replies = ["hang"];
	new Conversation(services()).send("Go", []);
	const again = new Conversation(services());
	expect(again.working()).toBe(false);
	expect(again.turns[0]).toMatchObject({ request: "Go", state: "stopped" });
	again.clear();
	expect(again.turns).toHaveLength(0);
	expect(new Conversation(services()).turns).toHaveLength(0);
});

it("does not let a conversation that was left write into the next one", async () => {
	replies = ["hang", { text: "New." }];
	const conversation = new Conversation(services());
	conversation.send("Old", []);
	conversation.clear();
	conversation.send("Next", []);
	await idle(conversation);
	expect(conversation.turns).toHaveLength(1);
	expect(conversation.turns[0]).toMatchObject({ request: "Next", state: "done" });
});
