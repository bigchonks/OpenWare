// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { formatText } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const NOT_FOUND = "The search item wasn't found.";

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "red fox, red-fox\nRed hen" });
	await session.run("text.select", { paragraph: 1, start: 0, to: 1, end: 0 });
});

function texts(): string[] {
	return session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? [block.runs.map((run) => run.text).join("")] : [],
		);
}

function selected() {
	return session
		.state()
		.selection.ranges.map(({ paragraph, start, end }) => [paragraph, start, end]);
}

test("Options stay until they are changed, and a wrong one changes none", async () => {
	await session.run("edit.find-options", { matchCase: true });
	await expect(
		session.run("edit.find-options", { matchCase: false, direction: "Left" }),
	).rejects.toThrow();
	expect(await session.run("edit.search", { text: "Red" })).toBe(1);
	await session.run("edit.find-options", { matchCase: false, wholeWords: true });
	expect(await session.run("edit.search", { text: "re" })).toBe(0);
});

test("Down and Up stop at the ends of the document", async () => {
	await session.run("edit.find-options", { direction: "Down" });
	for (const _ of [1, 2, 3]) await session.run("edit.find", { findWhat: "red" });
	expect(selected()).toEqual([[2, 0, 3]]);
	await expect(session.run("edit.find", { findWhat: "red" })).rejects.toThrow(NOT_FOUND);
	await session.run("edit.find-options", { direction: "Up" });
	await session.run("edit.find", { findWhat: "red" });
	expect(selected()).toEqual([[1, 9, 12]]);
	expect(
		await session.run("edit.replace-all", { findWhat: "fox", replaceWith: "cat", rest: true }),
	).toBe(1);
	expect(texts()[0]).toBe("red cat, red-fox");
});

test("Punctuation and spaces can be passed over", async () => {
	await session.run("edit.find-options", { ignorePunctuation: true, ignoreSpace: true });
	expect(await session.run("edit.find-in", { findWhat: "redfox" })).toBe(2);
	expect(selected()).toEqual([
		[1, 0, 7],
		[1, 9, 16],
	]);
});

test("Wildcards that make no pattern are a problem of the search and not of the pane", async () => {
	await session.run("edit.find-options", { wildcards: true });
	await expect(session.run("edit.find", { findWhat: "(red" })).rejects.toThrow("Pattern Match");
	await expect(session.run("edit.search", { text: "[" })).rejects.toThrow("Pattern Match");
	expect(session.state().search.results).toEqual([]);
});

test("Delete takes all that Find In selected, and typing only the last of it", async () => {
	await session.run("edit.find-in", { findWhat: "red" });
	expect(session.state().selection.text).toBe("red\nred\nRed");
	await session.run("text.delete");
	expect(texts()).toEqual([" fox, -fox", " hen"]);
	expect(selected()).toEqual([[1, 0, 0]]);
	await session.run("edit.undo");
	expect(texts()).toEqual(["red fox, red-fox", "Red hen"]);
	await session.run("text.type", { text: "x" });
	expect(texts()).toEqual(["red fox, red-fox", "x hen"]);
});

test("Find In looks only where it is told to", async () => {
	await session.run("text.select", { paragraph: 1, start: 0, to: 1, end: 8 });
	expect(await session.run("edit.find-in", { findWhat: "red", where: "Current Selection" })).toBe(
		1,
	);
	await expect(
		session.run("edit.find-in", { findWhat: "red", where: "Footnotes" }),
	).rejects.toThrow(NOT_FOUND);
	expect(selected()).toEqual([[1, 0, 3]]);
});

test("Formatting adds up for each box until that is cleared", async () => {
	await session.run("edit.find-format", { box: "find", font: { style: "Bold", size: 14 } });
	await session.run("edit.find-format", { box: "find", highlight: false });
	expect(formatText("find")).toBe("Format: Bold, 14 pt, Not Highlight");
	await expect(
		session.run("edit.find-format", { box: "find", style: "No such style" }),
	).rejects.toThrow("There is no style named No such style.");
	await expect(
		session.run("edit.find-format", { box: "find", font: { size: 1e9 } }),
	).rejects.toThrow();
	await session.run("edit.find-format", { box: "find", font: {} });
	expect(formatText("find")).toBe("Format: Not Highlight");
	await session.run("edit.find-format", { box: "find" });
	expect(formatText("find")).toBe("");
});

test("Text is found by its paragraph's formatting and style", async () => {
	await session.run("text.select", { paragraph: 2, start: 0, to: 2, end: 0 });
	await session.run("style.apply", { style: "Heading 1" });
	await session.run("format.paragraph", { alignment: "Centred" });
	const paragraph = { alignment: "Centred" };
	await session.run("edit.find-format", { box: "find", style: "heading 1", paragraph });
	expect(await session.run("edit.find-in", { findWhat: "red" })).toBe(1);
	expect(selected()).toEqual([[2, 0, 3]]);
	expect(await session.run("edit.find-in", { findWhat: "" })).toBe(1);
	expect(selected()).toEqual([[2, 0, 7]]);
});

test("Replaced text gets the formatting chosen, in one step of Undo", async () => {
	const paragraph = { alignment: "Right" };
	const font = { style: "Bold", underline: "Double" };
	await session.run("edit.find-format", { box: "replace", font, paragraph, highlight: true });
	const before = session.state().undo.length;
	await session.run("edit.replace-all", { findWhat: "fox", replaceWith: "^&es" });
	expect(session.state().undo.length).toBe(before + 1);
	expect(texts()).toEqual(["red foxes, red-foxes", "Red hen"]);
	const [first, second] = session.state().body;
	if (first?.kind !== "paragraph" || second?.kind !== "paragraph") throw new Error("No text");
	expect([first.align, second.align]).toEqual(["right", "left"]);
	const bold = first.runs.filter((run) => run.bold);
	expect(bold.map((run) => run.text)).toEqual(["foxes", "foxes"]);
	expect(bold.every((run) => run.underline === "double")).toBe(true);
});

test("Replacing one match goes on to the next", async () => {
	await session.run("edit.find-format", { box: "replace", font: { style: "Italic" } });
	const args = { findWhat: "red", replaceWith: "" };
	await session.run("edit.replace", args);
	await session.run("edit.replace", args);
	expect(texts()[0]).toBe("red fox, red-fox");
	expect(selected()).toEqual([[1, 9, 12]]);
	await session.run("edit.find-format", { box: "replace" });
	await session.run("edit.replace", { ...args, replaceWith: "a^pb" });
	expect(texts()).toEqual(["red fox, a", "b-fox", "Red hen"]);
	expect(selected()).toEqual([[3, 0, 3]]);
});

test("The marks of notes are found, and stay with the text that is found", async () => {
	await session.run("text.select", { paragraph: 1, start: 3, to: 1, end: 3 });
	await session.run("note.insert-footnote");
	await session.run("text.type", { text: "A note" });
	expect(
		await session.run("edit.find-in", { findWhat: "^e", where: "Main Document" }).catch(() => 0),
	).toBe(0);
	await session.run("text.select", { paragraph: 1, start: 0, to: 1, end: 0 });
	expect(await session.run("edit.replace-all", { findWhat: "red^f", replaceWith: "(^&)" })).toBe(1);
	expect(texts()[0]).toMatch(/^\(red.\) fox/su);
	expect(await session.run("edit.find-in", { findWhat: "note", where: "Footnotes" })).toBe(1);
});

test("Reading Highlight follows the text until it is cleared or another document is open", async () => {
	expect(await session.run("edit.reading-highlight", { findWhat: "hen" })).toBe(1);
	await session.run("text.type", { text: "hen\n" });
	expect(session.state().readingHighlight.map(({ paragraph }) => paragraph)).toEqual([1, 3]);
	expect(await session.run("edit.reading-highlight", { on: false })).toBe(0);
	expect(session.state().readingHighlight).toEqual([]);
	await session.run("edit.reading-highlight", { findWhat: "hen" });
	await session.run("file.new", { unsaved: "discard" });
	await session.run("text.type", { text: "hen" });
	expect(session.state().readingHighlight).toEqual([]);
});

test("Cut and Copy take every range that is selected", async () => {
	await session.run("edit.find-in", { findWhat: "red" });
	await session.run("edit.copy");
	await session.run("text.select", { paragraph: 2, start: 7, to: 2, end: 7 });
	await session.run("edit.paste");
	expect(texts()).toEqual(["red fox, red-fox", "Red henred", "red", "Red"]);
	await session.run("edit.find-in", { findWhat: "fox" });
	await session.run("edit.cut");
	expect(texts()[0]).toBe("red , red-");
});
