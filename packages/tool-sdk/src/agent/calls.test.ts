// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type HeadlessSession, trackSession } from "../headless/index.ts";
import { type AnswerMessage, isAnswerMessage } from "../protocol.ts";
import type { AppCall } from "../types.ts";
import { answerCall } from "./calls.ts";
import type { Catalog } from "./catalog.ts";

const CATALOG: Catalog = {
	project: "notes",
	about: "Notes holds one note.",
	commands: [
		{ id: "text.type", feature: "notes.text", summary: "Types text. At the cursor" },
		{ id: "text.bold", feature: "notes.text", summary: "Makes text bold" },
		{ id: "file.print", feature: "notes.print", summary: "Prints the note" },
	],
	save: [{ name: "format", about: "txt or md" }],
};

const given: unknown[] = [];
const session: HeadlessSession = {
	open: async (files) => void given.push(["open", files]),
	run: async (command, args) => {
		if (command === "text.bold") throw new Error("Select some text first");
		given.push([command, args]);
		return command === "text.type" ? undefined : { done: true };
	},
	state: () => ({
		title: "Snakes",
		pages: Array.from({ length: 900 }, (_, page) => `page ${page} of the note`),
	}),
	save: async (options) => ({ name: `note.${options?.format}`, bytes: new Uint8Array([1, 2]) }),
	commands: () => ["text.type", "text.bold"],
};

const ask = async (call: AppCall): Promise<AnswerMessage> => {
	const answer = await answerCall({ type: "call", id: 7, call });
	expect(isAnswerMessage(answer)).toBe(true);
	expect(answer.id).toBe(7);
	return answer;
};
const text = async (call: AppCall) => {
	const answer = await ask(call);
	return answer.ok ? answer.result : `problem: ${answer.error}`;
};

beforeEach(() => {
	given.length = 0;
	trackSession(session);
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify(CATALOG))),
	);
});
afterEach(() => vi.unstubAllGlobals());

it("says what the app is for and how it saves", async () => {
	expect(await text({ op: "about" })).toBe(
		"Notes holds one note.\nSave options:\nformat: txt or md",
	);
});

it("lists only the commands this build has", async () => {
	expect(await text({ op: "commands" })).toBe("text.type  Types text\ntext.bold  Makes text bold");
	expect(await text({ op: "commands", search: "bold" })).toBe("text.bold  Makes text bold");
	expect(await text({ op: "describe", commands: ["none"] })).toBe("problem: none is not a command");
});

it("runs a command in the interface's session, with files in place of the argument files", async () => {
	expect(await text({ op: "run", command: "text.type", args: { text: "Hi" } })).toBe("Done.");
	const files = [{ name: "a.txt", bytes: new Uint8Array([3]) }];
	await ask({ op: "run", command: "text.type", args: { at: 1 }, files });
	expect(given).toEqual([
		["text.type", { text: "Hi" }],
		["text.type", { at: 1, files }],
	]);
	expect(await text({ op: "run", command: "text.bold" })).toBe("problem: Select some text first");
});

it("gives a part of the state, and an outline of one that is too long", async () => {
	expect(await text({ op: "state", path: ["title"] })).toBe("Snakes");
	expect(await text({ op: "state", path: ["pages", 2] })).toBe("page 2 of the note");
	const whole = await text({ op: "state" });
	expect(whole).toContain("title (8 characters)");
	expect(whole).toMatch(/pages \(list of 900, \d+ characters\)/);
	expect(await text({ op: "state", path: ["pages"] })).toContain("and 840 more");
	expect(await text({ op: "state", path: ["none"] })).toMatch(/^problem: The state has nothing/);
});

it("gives a saved file back", async () => {
	const answer = await ask({ op: "save", options: { format: "txt" } });
	expect(answer).toMatchObject({ ok: true, result: { name: "note.txt" } });
});
