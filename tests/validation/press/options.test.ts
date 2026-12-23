import { expect, test } from "vitest";
import type { PressState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { reopen } from "../../harness/validation.ts";
import {
	dialogSettings,
	expectSettings,
	isOn,
	makeLine,
	makeShapes,
	newDocument,
	openFile,
	type Press,
	random,
	readDocx,
	saveDocx,
	selectText,
	setting,
	textsIn,
} from "./support.ts";
import { expectMissing, exportedPdf, holds, madeWords, makeExtra } from "./support-files.ts";

/** What the Options dialog shows as it opens. */
const shown = (tool: Press) => dialogSettings(tool, "file.options");

test("press.options.name", async () => {
	const values = random("press.options.name");
	const line = makeLine(values);
	const [first = "", last = "", typed = ""] = madeWords(values, 3);
	const userName = `${first} ${last}`;
	const tool = await openFile(line.file);
	await tool.run("file.options", { userName });
	expect(textsIn(tool)).toEqual([line.paragraph(1).text]);
	expect(tool.state().document.unsaved, "a change of the document").toBe(false);
	await tool.run("file.new");
	await tool.run("text.type", { text: typed });
	const docx = await saveDocx(tool);
	expect(await shown(tool)).toMatchObject({ userName, initials: `${first[0]}${last[0]}` });
	expect(textsIn(docx)).toEqual([typed]);
	expect(docx.properties["dc:creator"]).toBe(userName);
});

test("press.options.typing", async () => {
	const values = random("press.options.typing");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const [before = "", replacement = ""] = madeWords(values, 2);
	const at = values.int(2, 5);
	const [first, second] = [line.word(1, at), line.word(1, at + 1)];
	const added = `${text.slice(0, first.start)}${before} ${text.slice(first.start)}`;
	const tool = await openFile(line.file);
	await selectText(tool, 1, first.text);
	await tool.run("file.options", { typingReplaces: false });
	await tool.run("text.type", { text: `${before} ` });
	expect(textsIn(tool)).toEqual([added]);
	await tool.run("file.options", { typingReplaces: true });
	await selectText(tool, 1, second.text);
	await tool.run("text.type", { text: replacement.toLowerCase() });
	expect(textsIn(tool)).toEqual([added.replace(second.text, replacement.toLowerCase())]);
});

test("press.options.export", async () => {
	const values = random("press.options.export");
	const extra = makeExtra(values);
	const drawing = makeShapes(values);
	const tool = await openFile(extra.file);
	const without = await exportedPdf(tool);
	expectMissing(without.pdf, extra.hidden);
	await tool.run("file.options", { exportHiddenText: true });
	const { pdf } = await exportedPdf(tool);
	for (const hidden of extra.hidden) expect(holds(pdf.pages[0], hidden), hidden).toBe(true);
	await tool.run("file.options", { exportDrawings: false });
	await tool.open([drawing.file]);
	const shapes = await exportedPdf(tool);
	expect(holds(shapes.pdf.pages[0], drawing.paragraph(1).text), "the paragraph").toBe(true);
	expectMissing(shapes.pdf, [drawing.note]);
});

test("press.options.kept", async () => {
	const values = random("press.options.kept");
	const unit = values.pick(["Inches", "Millimetres", "Points", "Picas"]);
	const marks = values.pick([
		"showParagraphMarks",
		"showTabs",
		"showSpaces",
		"showOptionalHyphens",
	]);
	const tool = await newDocument();
	const defaults = tool.state().options;
	await tool.run("file.options", { unit, [marks]: true });
	// A new session on the same device: its scratch files are there, and no document to restore.
	const again = await reopen<PressState>(tool, { state: null });
	expect(await shown(again)).toMatchObject({ unit, [marks]: true });
	expect(again.state().options).toEqual({ ...defaults, unit, [marks]: true });
});

test("press.options.document", async () => {
	const values = random("press.options.document");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await tool.run("file.options", { hideSpellingErrors: true });
	const saved = await tool.save();
	expect(isOn(setting(readDocx(saved), "w:hideSpellingErrors"))).toBe(true);
	await tool.run("file.new");
	expect((await shown(tool)).hideSpellingErrors, "in a new document").toBe(false);
	await tool.open([saved]);
	expect((await shown(tool)).hideSpellingErrors, "in the saved document").toBe(true);
});

test("press.options.settings", async () => {
	const tool = await openFile(makeLine(random("press.options.settings")).file);
	await expectSettings(tool, "press.options");
	expect(await shown(tool)).toMatchObject({ unit: "Centimetres", overtype: false });
});
