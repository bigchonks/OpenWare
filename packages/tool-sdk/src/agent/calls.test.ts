// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type DocumentPart, type HeadlessSession, trackSession } from "../headless/index.ts";
import { type AnswerMessage, isAnswerMessage } from "../protocol.ts";
import type { AppCall } from "../types.ts";
import { answerCall } from "./calls.ts";
import { type Catalog, listed, offered } from "./catalog.ts";
import { forgetReading } from "./reading.ts";

const CATALOG: Catalog = {
	project: "notes",
	about: "Notes holds one note.",
	commands: [
		{
			id: "text.type",
			feature: "notes.text",
			summary: "Types text. At the cursor",
			args: [{ name: "text", about: "the text" }],
		},
		{ id: "text.bold", feature: "notes.text", summary: "Makes text bold" },
		{ id: "file.print", feature: "notes.print", summary: "Prints the note" },
		{
			id: "text.colour",
			feature: "notes.text",
			summary: "Colours the text",
			args: [
				{ name: "colour", about: "a colour by name" },
				{ name: "size", about: "in points", type: "number" },
				{ name: "line", about: "how it is underlined", options: ["Dash", "Dot"] },
			],
		},
		{ id: "table.add", feature: "notes.table", summary: "Adds a row" },
	],
	save: [{ name: "format", about: "txt or md" }],
};

const given: unknown[] = [];
const dismissed = vi.fn();
let parts: DocumentPart[] = [];
const session: HeadlessSession = {
	open: async (files) => void given.push(["open", files]),
	run: async (command, args) => {
		if (command === "text.bold") throw new Error("Select some text first");
		if (command === "text.colour" && args?.colour !== "Red")
			throw new Error(`There is no colour ${args?.colour}`);
		given.push([command, args]);
		return command === "text.type" ? undefined : { done: true };
	},
	state: () => ({
		disabled: ["table.add"],
		title: "Snakes",
		pages: Array.from({ length: 900 }, (_, page) => `page ${page} of the note`),
	}),
	save: async (options) => ({ name: `note.${options?.format}`, bytes: new Uint8Array([1, 2]) }),
	commands: () => ["text.type", "text.bold", "text.colour", "table.add"],
	read: () => ({ about: "A note.", parts }),
	dismissProblem: dismissed,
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
	dismissed.mockClear();
	parts = [];
	forgetReading();
	trackSession(session);
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify(CATALOG))),
	);
});
afterEach(() => vi.unstubAllGlobals());

it("says what the app is for, how it saves and what its commands are", async () => {
	expect(await text({ op: "about" })).toBe(
		"Notes holds one note.\nSave options:\nformat: txt or md\ntext.type  Types text\ntext.bold  Makes text bold\ntext.colour  Colours the text\ntable.add  Adds a row",
	);
});

it("tells of the everyday commands in full at once, and of the others by id", () => {
	const known = { ...CATALOG, common: ["text.type"], tips: ["Type it."] };
	expect(offered(known, ["text.type", "text.bold"], 8000)).toBe(
		'How to work in it:\n- Type it.\nThe commands most work takes:\ntext.type\n  Types text. At the cursor\n  Arguments:\n    text: the text\nAll others by id, "text. type, bold" standing for text.type and text.bold. Look them up before you run them:\ntext. bold',
	);
});

it("lists only the commands this build has, and finds them in full by words", async () => {
	expect(await text({ op: "commands" })).not.toContain("file.print");
	expect(await text({ op: "commands", search: "bold text" })).toBe(
		"text.bold\n  Makes text bold\n\nLess close:\ntext.type  Types text\ntext.colour  Colours the text",
	);
	expect(await text({ op: "commands", search: "adding rows" })).toMatch(/^table\.add\n/);
	expect(await text({ op: "commands", search: "zebra" })).toBe("There are none.");
	expect(await text({ op: "describe", commands: ["none"] })).toBe("problem: none is not a command");
});

it("runs a command in the interface's session, with files in place of the argument files", async () => {
	expect(await text({ op: "run", command: "text.type", args: { text: "Hi" } })).toBe("Done.");
	expect(given).toEqual([["text.type", { text: "Hi" }]]);
	expect(dismissed).not.toHaveBeenCalled();
});

it("keeps what an agent did wrong from the person, and tells the agent how to call it", async () => {
	expect(await text({ op: "run", command: "text.bold" })).toBe(
		"problem: Select some text first\nThe command:\ntext.bold\n  Makes text bold",
	);
	expect(dismissed).toHaveBeenCalledOnce();
});

it("takes an argument however it is written", async () => {
	const args = { colour: "red", size: "12", line: "dash" };
	expect(await text({ op: "run", command: "text.colour", args })).toContain("done");
	expect(given).toEqual([["text.colour", { colour: "Red", size: 12, line: "Dash" }]]);
	expect(await text({ op: "run", command: "text.colour", args: { colour: "mud" } })).toMatch(
		/^problem: There is no colour mud\n/,
	);
});

it("does not run what would do nothing or something else", async () => {
	expect(await text({ op: "run", command: "table.add" })).toMatch(/^problem: It is switched off/);
	expect(await text({ op: "run", command: "text.type", args: { words: "Hi" } })).toBe(
		"problem: text.type has no argument words, so it was not run. The command:\ntext.type\n  Types text. At the cursor\n  Arguments:\n    text: the text",
	);
	expect(given).toEqual([]);
});

it("says what would have worked", async () => {
	expect(await text({ op: "describe", commands: ["text.type", "format.bold"] })).toBe(
		"text.type\n  Types text. At the cursor\n  Arguments:\n    text: the text\n\nformat.bold is not a command. The closest:\ntext.bold  Makes text bold",
	);
	expect(await text({ op: "state", path: ["body"] })).toBe(
		'problem: The state has nothing at "body". There are: disabled, title, pages',
	);
	expect(await text({ op: "state", path: ["pages", 900] })).toContain("a list of 900");
});

const paragraphs = (...texts: string[]) =>
	texts.map((words, index) => ({ name: `${index + 1}`, text: words }));

it("reads the document by the numbers commands take, and the rest of a long one from where it stopped", async () => {
	parts = paragraphs("One", "Two");
	expect(await text({ op: "read" })).toBe("A note.\n1: One\n2: Two");
	parts = paragraphs(...Array.from({ length: 30 }, () => "x".repeat(1000)));
	const first = await text({ op: "read" });
	expect(first).toContain("(19 more: read from 12)");
	expect(await text({ op: "read", from: 30 })).toMatch(/^A note\.\n\(29 before this\)\n30: x+$/);
	parts = paragraphs("y".repeat(5000));
	expect(await text({ op: "read" })).toMatch(/y\.\.\. \(3000 characters more\)$/);
});

it("tells only what changed since the document was read", async () => {
	parts = paragraphs("One", "Two", "Three");
	await text({ op: "read" });
	const changed = () => text({ op: "read", changed: true });
	expect(await changed()).toBe("A note.\nThe text and its formatting are as before.");
	parts = paragraphs("One", "Two and a half", "Three");
	expect(await changed()).toBe("A note.\nNow:\n2: Two and a half");
	parts = paragraphs("One", "New", "Two and a half", "Three");
	expect(await changed()).toBe("A note.\nNow:\n2: New\nWhat followed is the same, from 3 on.");
	parts = paragraphs("One", "Three");
	expect(await changed()).toBe(
		"A note.\n2 removed after 1.\nWhat followed is the same, from 2 on.",
	);
});

it("gives a list that is too long as ids by area", () => {
	const ids = Array.from({ length: 600 }, (_, index) => `text.type-${index}`);
	const commands = [...ids, "file.print"].map((id) => ({ id, feature: "f", summary: "Does it" }));
	const list = listed({ ...CATALOG, commands }, [], "", 8000);
	expect(list.split("\n")).toHaveLength(3);
	expect(list).toContain("\ntext. type-0, type-1, ");
	expect(list).toContain("\nfile. print");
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
