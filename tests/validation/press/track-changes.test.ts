import { expect, test } from "vitest";
import {
	descendants,
	isOn,
	makeDocument,
	makeLine,
	openFile,
	place,
	placeAtEnd,
	random,
	saveDocx,
	select,
	selectText,
	setting,
	textAt,
	textIn,
	textsIn,
	word,
} from "./support.ts";
import { changesOf, makeReview, openTracked, tracking } from "./support-review.ts";

test("press.track-changes.typing", async () => {
	const values = random("press.track-changes.typing");
	const line = makeLine(values);
	const typed = `${word(values)} `;
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("tracking.track-changes");
	await tool.run("text.type", { text: typed });
	expect(textAt(tool, 1)).toBe(typed + line.paragraph(1).text);
	expect(changesOf(tool)).toEqual([["Inserted", "Guest", typed]]);
	const docx = await saveDocx(tool);
	expect(isOn(setting(docx, "w:trackRevisions"))).toBe(true);
	expect(docx.changes).toMatchObject([{ kind: "inserted", author: "Guest", text: typed }]);
	await tool.run("tracking.track-changes");
	expect(tracking(tool)).toBe(false);
	// Each is set twice: a given value is what Track Changes is then, whatever it was.
	for (const on of [true, true, false, false]) {
		await tool.run("tracking.track-changes", { on });
		expect(tracking(tool)).toBe(on);
	}
});

test("press.track-changes.replace", async () => {
	const values = random("press.track-changes.replace");
	const line = makeLine(values);
	const { text: old, start, end } = line.word(1, values.int(2, 6));
	const typed = word(values).toLowerCase().slice(0, values.int(3, 6));
	const tool = await openTracked(line.file);
	await selectText(tool, 1, old);
	await tool.run("text.type", { text: typed });
	const { text } = line.paragraph(1);
	expect(textAt(tool, 1)).toBe(text.slice(0, end) + typed + text.slice(end));
	const { changes } = tool.state();
	expect(changes).toHaveLength(2);
	const after = { kind: "Inserted", text: typed, start: end, end: end + typed.length };
	expect(changes).toMatchObject([{ kind: "Deleted", text: old, start, end }, after]);
	const docx = await saveDocx(tool);
	expect(docx.changes.map((change) => [change.kind, change.text])).toEqual([
		["deleted", old],
		["inserted", typed],
	]);
	expect(descendants(docx.document, "w:delText").map(textIn).join("")).toBe(old);
});

test("press.track-changes.own-insertion", async () => {
	const values = random("press.track-changes.own-insertion");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const typed = word(values);
	const kept = typed.slice(0, -1);
	const tool = await openTracked(line.file);
	await place(tool, 1);
	await tool.run("text.type", { text: `${typed} ` });
	await tool.run("text.delete", { what: "character-before" });
	await tool.run("text.delete", { what: "character-before" });
	expect(textAt(tool, 1)).toBe(kept + text);
	expect(changesOf(tool)).toEqual([["Inserted", "Guest", kept]]);
	await tool.run("text.type", { text: "xt" });
	expect(textAt(tool, 1)).toBe(`${kept}xt${text}`);
	expect(changesOf(tool)).toEqual([["Inserted", "Guest", `${kept}xt`]]);
});

test("press.track-changes.others", async () => {
	const values = random("press.track-changes.others");
	const { file, sam, very } = makeReview(values);
	const split = values.int(1, very.text.length - 2);
	const [head, tail] = [very.text.slice(0, split), very.text.slice(split)];
	const typed = "XX";
	const from = very.start + split;
	const tool = await openTracked(file);
	await place(tool, 1, from);
	await tool.run("text.type", { text: typed });
	const start = from + typed.length;
	await select(tool, { paragraph: 1, start, end: start + tail.length });
	await tool.run("text.delete");
	expect(changesOf(tool).slice(0, 4)).toEqual([
		["Inserted", sam, head],
		["Inserted", "Guest", typed],
		["Inserted", sam, `${tail} `],
		["Deleted", "Guest", tail],
	]);
	const { document } = await saveDocx(tool);
	const inside = descendants(document, "w:ins")
		.filter((change) => change.attributes["w:author"] === sam)
		.flatMap((change) => descendants(change, "w:del"));
	expect(inside.map((change) => change.attributes["w:author"])).toContain("Guest");
	const deleted = inside.flatMap((change) => descendants(change, "w:delText"));
	expect(deleted.map(textIn).join("")).toBe(tail);
});

test("press.track-changes.paragraph", async () => {
	const values = random("press.track-changes.paragraph");
	const report = makeDocument(values);
	const { text } = report.paragraph(3);
	const { end } = report.word(3, values.int(2, 7));
	const tool = await openTracked(report.file);
	await place(tool, 3, end);
	await tool.run("text.type", { text: "\n" });
	await placeAtEnd(tool, 5);
	await tool.run("text.delete");
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	texts.splice(2, 1, text.slice(0, end), text.slice(end));
	expect(textsIn(tool)).toEqual(texts);
	const { changes } = tool.state();
	expect(changes).toHaveLength(2);
	expect(changes).toMatchObject([
		{ kind: "Inserted", text: "\n", paragraph: 3 },
		{ kind: "Deleted", text: "\n", paragraph: 5 },
	]);
});

test("press.track-changes.mode", async () => {
	const values = random("press.track-changes.mode");
	const line = makeLine(values);
	const [first = "", second = ""] = values.shuffle([..."ABCDEFGH"]);
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("tracking.mode", { mode: "Reviewing" });
	expect(tracking(tool)).toBe(true);
	await tool.run("text.type", { text: first });
	await tool.run("tracking.mode", { mode: "Editing" });
	expect(tracking(tool)).toBe(false);
	await tool.run("text.type", { text: second });
	expect(textAt(tool, 1)).toBe(first + second + line.paragraph(1).text);
	expect(changesOf(tool)).toEqual([["Inserted", "Guest", first]]);
});
