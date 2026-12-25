import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;
type Parts = Record<string, Uint8Array>;

const MAIN = "word/document.xml";
const SETTINGS = "word/settings.xml";

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "The quick fox\nA lazy dog" });
	await session.run("text.place", { paragraph: 1, offset: 5 });
});

const comments = () => session.state().comments;
const texts = () => comments().map(({ text }) => text);
const isDisabled = (command: string) => session.state().disabled.includes(command);

async function comment(text: string, args: Record<string, unknown> = {}): Promise<void> {
	await session.run("comment.new");
	await session.run("comment.post", { text, ...args });
}

async function savedParts(): Promise<Parts> {
	const { bytes } = await session.save({ name: "Saved", format: "docx" });
	return unzipSync(bytes);
}

const xmlOf = (parts: Parts, path: string) => strFromU8(parts[path] ?? new Uint8Array());

async function open(parts: Parts): Promise<void> {
	await session.open([{ name: "Made.docx", bytes: zipSync(parts) }]);
}

test("comments on the word at the cursor, on several paragraphs and on an empty one", async () => {
	await comment("One word");
	expect(comments()[0]).toMatchObject({ paragraph: 1, start: 4, end: 9, initials: "G" });
	await session.run("text.select", { paragraph: 1, start: 10, to: 2, end: 6 });
	await comment("Both", { author: "Ana Lima" });
	expect(comments()[1]).toMatchObject({ paragraph: 1, start: 10, end: 6, initials: "AL" });
	await session.run("text.place", { paragraph: 2, offset: 10 });
	await session.run("text.type", { text: "\n" });
	await comment("Nothing here");
	expect(comments()[2]).toMatchObject({ paragraph: 3, start: 0, end: 0 });
	expect(session.state().selection.comment).toBe(3);
});

test("keeps threads, replies and what is resolved in a saved file", async () => {
	await comment("One\nTwo");
	await session.run("comment.reply", { text: "Yes", author: "Ana" });
	await session.run("comment.resolve");
	await comment("Other");
	const before = comments();
	expect(before.map(({ resolved }) => resolved)).toEqual([true, false]);
	await open(await savedParts());
	expect(comments()).toEqual(before);
});

test("replies to and resolves a comment of a file without the part for that", async () => {
	await comment("Old");
	const parts = await savedParts();
	const plain = Object.entries(parts).map(([path, bytes]) => {
		if (path === "word/commentsExtended.xml") return [];
		const isText = path.endsWith(".xml") || path.endsWith(".rels");
		const xml = strFromU8(bytes)
			.replace(/<Relationship [^>]*commentsExtended[^>]*>/g, "")
			.replace(/<Override [^>]*commentsExtended[^>]*>/g, "")
			.replace(/ w14:paraId="[^"]*"/g, "");
		return [[path, isText ? strToU8(xml) : bytes] as const];
	});
	await open(Object.fromEntries(plain.flat()));
	await session.run("comment.reply", { comment: 1, text: "New" });
	await session.run("comment.resolve", { comment: 1 });
	await open(await savedParts());
	expect(comments()).toMatchObject([{ text: "Old", resolved: true, replies: [{ text: "New" }] }]);
});

test("comments on an object and on cells", async () => {
	await session.run("text.place", { paragraph: 2, offset: 10 });
	await session.run("table.insert", { rows: 2, columns: 2 });
	const corner = { table: 1, row: 1, column: 1 };
	await session.run("table.select", { what: "row", ...corner });
	await comment("A row");
	expect(comments()[0]).toMatchObject({ in: corner, text: "A row" });
	await open(await savedParts());
	expect(texts()).toEqual(["A row"]);
});

test("moves the cursor out of a comment's text before that goes or changes its number", async () => {
	await comment("First");
	await session.run("text.place", { paragraph: 2, offset: 3 });
	await comment("Second");
	await session.run("text.place", { in: { comment: 2 }, paragraph: 1, offset: 6 });
	await session.run("text.type", { text: " too" });
	expect(texts()).toEqual(["First", "Second too"]);
	expect(isDisabled("comment.new")).toBe(true);
	await session.run("comment.delete", { comment: 1 });
	expect(session.state().selection.cursor).toMatchObject({ in: null, paragraph: 2, offset: 2 });
	await session.run("comment.delete");
	expect(texts()).toEqual([]);
	await session.run("edit.undo", { steps: 1 });
	expect(texts()).toEqual(["Second too"]);
});

test("saves no comment whose text is gone, and no marks once a thread is deleted", async () => {
	await comment("Gone");
	await session.run("comment.reply", { text: "Too" });
	await session.run("comment.delete");
	const parts = await savedParts();
	expect(xmlOf(parts, MAIN)).not.toContain("w:comment");
	expect(xmlOf(parts, "word/comments.xml")).not.toContain("<w:comment ");
	expect(xmlOf(parts, "word/commentsExtended.xml")).not.toContain("<w15:commentEx ");
});

test("answers bad input with a problem and changes nothing", async () => {
	await comment("Kept");
	const before = comments();
	const bad: readonly (readonly [string, Record<string, unknown>, string])[] = [
		["comment.reply", { comment: 9, text: "x" }, "There is no comment 9."],
		["comment.edit", { comment: 1, reply: 4, text: "x" }, "There is no reply 4."],
		["comment.edit", { comment: 1, text: " \n" }, "A comment needs text."],
		["comment.delete", { comment: -1e300 }, "There is no comment"],
		["comment.resolve", { comment: 1, on: "yes" }, "on must be true or false."],
		["comment.select", { comment: null }, "comment must be a whole number."],
		["comment.show", { as: "nowhere" }, "as must be one of contextual, list."],
	];
	for (const [command, args, problem] of bad) {
		await expect(session.run(command, args)).rejects.toThrow(problem);
	}
	expect(comments()).toEqual(before);
	await session.run("comment.new");
	await expect(session.run("comment.post", { text: "" })).rejects.toThrow("needs text");
	expect(isDisabled("comment.post")).toBe(false);
	expect(comments()).toEqual(before);
});

test("lets nobody comment in headers and protected files, unless those allow comments", async () => {
	const parts = await savedParts();
	const protect = (edit: string) => {
		const own = `<w:documentProtection w:edit="${edit}" w:enforcement="1"/>`;
		const xml = xmlOf(parts, SETTINGS).replace(/<w:settings[^>]*?(\/?)>/, (tag, closed) =>
			closed ? `${tag.replace("/>", ">")}${own}</w:settings>` : `${tag}${own}`,
		);
		return open({ ...parts, [SETTINGS]: strToU8(xml) });
	};
	await protect("readOnly");
	expect(isDisabled("comment.new")).toBe(true);
	await protect("comments");
	expect(isDisabled("comment.new")).toBe(false);
	await open(parts);
	await session.run("header.edit");
	expect(isDisabled("comment.new")).toBe(true);
	expect(isDisabled("comment.show")).toBe(false);
});
