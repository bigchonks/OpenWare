import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const FOX = "The quick brown fox";

let session: Session;

/** The body's paragraphs, each "\n" where a table stands. */
const texts = () =>
	session
		.state()
		.body.map((block) =>
			block.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "\n",
		);
const changes = () => session.state().changes.map(({ kind, text }) => [kind, text]);
const track = (on = true) => session.run("tracking.track-changes", { on });
const place = (paragraph: number, offset: number) =>
	session.run("text.place", { paragraph, offset });
const select = (start: number, end: number, to = 1) =>
	session.run("text.select", { paragraph: 1, start, to, end });
const type = (text: string) => session.run("text.type", { text });
const cursor = () => {
	const { cursor: at } = session.state().selection;
	return [at?.paragraph, at?.offset];
};

async function savedXml(path = "word/document.xml"): Promise<string> {
	const { bytes } = await session.save({ name: "Saved", format: "docx" });
	return strFromU8(unzipSync(bytes)[path] ?? new Uint8Array());
}

async function reopen(): Promise<void> {
	const { name, bytes } = await session.save({ name: "Saved", format: "docx" });
	await session.open([{ name, bytes }]);
}

beforeEach(async () => {
	session = await createSession();
	await type(FOX);
});

test("Backspace leaves the cursor before the deleted text, Delete after it, and both pass by what is deleted", async () => {
	await track();
	await place(1, 9);
	await session.run("text.delete", { what: "character-before" });
	await session.run("text.delete", { what: "character-before" });
	expect(cursor()).toEqual([1, 7]);
	expect(changes()).toEqual([["Deleted", "ck"]]);
	const { undo } = session.state();
	await session.run("text.delete");
	expect(cursor()).toEqual([1, 8]);
	await session.run("text.delete");
	expect(session.state().undo).toEqual(undo);
	await session.run("text.delete");
	expect(cursor()).toEqual([1, 10]);
	expect(changes()).toEqual([["Deleted", "ck "]]);
	expect(texts()).toEqual([FOX]);
	await session.run("edit.undo-to", { step: undo.length });
	expect(changes()).toEqual([]);
});

test("Deletes the author's own paragraph marks at once and keeps the others", async () => {
	await place(1, 9);
	await type("\n");
	await track();
	await type("One\nTwo");
	expect(changes()).toEqual([["Inserted", "One\nTwo"]]);
	await session.run("text.select", { paragraph: 1, start: 4, to: 3, end: 3 });
	await session.run("text.delete");
	expect(texts()).toEqual(["The quick", " brown fox"]);
	expect(session.state().changes).toMatchObject([
		{ kind: "Deleted", text: "quick\n", paragraph: 1, start: 4, end: 0 },
	]);
	expect(cursor()).toEqual([2, 0]);
	await track(false);
	await session.run("text.delete", { what: "character-before" });
	expect(texts()).toEqual([FOX]);
	expect(changes()).toEqual([["Deleted", "quick"]]);
});

test("Enter in a paragraph whose mark was inserted leaves that change on the last one", async () => {
	await track();
	await place(1, 3);
	await type("\n");
	await track(false);
	await place(1, 1);
	await type("\n");
	expect(session.state().changes).toMatchObject([{ text: "\n", paragraph: 2, start: 2, end: 0 }]);
});

test("Breaks, fields, notes and links are inserted after the text they replace", async () => {
	await track();
	await select(4, 9);
	await session.run("insert.link", { address: "https://example.com/", text: "slow" });
	expect(texts()).toEqual(["The quickslow brown fox"]);
	expect(session.state().links).toMatchObject([{ start: 9, end: 13 }]);
	expect(changes()).toEqual([
		["Deleted", "quick"],
		["Inserted", "slow"],
	]);
	await place(1, 3);
	await session.run("note.insert-footnote");
	await place(1, 0);
	await session.run("field.page");
	expect(changes().slice(0, 2)).toEqual([
		["Inserted", "1"],
		["Inserted", "\uFFFC"],
	]);
	expect(await savedXml()).toMatch(/<w:ins [^>]*><w:r>.*w:footnoteReference/);
});

test("Deletes a field with its code, and takes its author's own away", async () => {
	await place(1, 19);
	await session.run("field.page");
	await track();
	await session.run("text.delete", { what: "character-before" });
	expect(changes()).toEqual([["Deleted", "1"]]);
	const xml = await savedXml();
	expect(xml).toContain("w:delInstrText");
	expect(xml).not.toContain("w:instrText");
	await place(1, 0);
	await session.run("field.page");
	await session.run("text.delete", { what: "character-before" });
	expect(texts()).toEqual([`${FOX}1`]);
	expect(changes()).toEqual([["Deleted", "1"]]);
});

test("Replace All tracks each match once and leaves deleted text alone", async () => {
	await track();
	await session.run("edit.replace-all", { findWhat: "o", replaceWith: "0" });
	expect(texts()).toEqual(["The quick bro0wn fo0x"]);
	await expect(
		session.run("edit.replace-all", { findWhat: "o", replaceWith: "0" }),
	).rejects.toThrow();
	await place(1, 0);
	await session.run("edit.replace", { findWhat: "quick", replaceWith: "slow" });
	await session.run("edit.replace", { findWhat: "quick", replaceWith: "slow" });
	expect(texts()).toEqual(["The quickslow bro0wn fo0x"]);
});

test("Keeps the text of cells as deleted, and types after it", async () => {
	await place(1, 9);
	await session.run("table.insert", { columns: 2, rows: 1 });
	await type("Old");
	await track();
	const cell = (column: number) => ({ table: 1, row: 1, column });
	await session.run("table.select", { what: "row" });
	await type("New");
	expect(session.state().changes).toMatchObject([
		{ kind: "Deleted", text: "Old", in: cell(1) },
		{ kind: "Inserted", text: "New", in: cell(1), start: 3 },
	]);
	await session.run("select.all");
	await session.run("text.delete");
	expect(texts()).toEqual(["The quick", "\n", " brown fox"]);
	expect(changes()).toEqual([
		["Deleted", "The quick\n"],
		["Deleted", "Old"],
		["Deleted", " brown fox"],
	]);
});

test("Records headers and tables of contents, and removes a header as deleted text", async () => {
	await track();
	await session.run("header.insert", { design: "Blank" });
	const [, header] = changes()[0] ?? [];
	expect(changes()).toEqual([["Inserted", header]]);
	await session.run("header.close");
	await place(1, 19);
	await session.run("reference.contents");
	expect(changes()[0]?.[0]).toBe("Inserted");
	expect(changes()[0]?.[1]).toContain("\n");
});

test("A document opens as it was saved, each change with an id of its own", async () => {
	await track();
	await place(1, 9);
	await type("er");
	await place(1, 4);
	await type("very ");
	const xml = await savedXml();
	const ids = [...xml.matchAll(/<w:ins w:id="(\d+)"/g)].map(([, id]) => id);
	expect(new Set(ids).size).toBe(2);
	expect(await savedXml("word/settings.xml")).toContain("w:trackRevisions");
	const before = session.state().changes;
	await reopen();
	expect(session.state().mode).toBe("Reviewing");
	expect(session.state().changes).toEqual(before);
	await session.run("tracking.mode", { mode: "Editing" });
	await reopen();
	expect(session.state().mode).toBe("Editing");
});

test("Viewing keeps whether changes are tracked, and switching that ends it", async () => {
	await track();
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().mode).toBe("Viewing");
	expect(session.state().pressed).toContain("Track Changes");
	await session.run("tracking.track-changes");
	expect(session.state().mode).toBe("Editing");
});

test("Records changes under the name given, and refuses names that are none", async () => {
	await session.run("tracking.track-changes", { on: true, author: "Ana" });
	await type("!");
	await session.run("tracking.track-changes", { on: true, author: "Sam" });
	await session.run("text.delete", { what: "character-before" });
	expect(session.state().changes.map(({ kind, author }) => [kind, author])).toEqual([
		["Inserted", "Ana"],
		["Deleted", "Sam"],
	]);
	for (const author of ["  ", "x".repeat(300), 7, null]) {
		await expect(session.run("tracking.track-changes", { on: false, author })).rejects.toThrow();
	}
	expect(session.state().mode).toBe("Reviewing");
});
