import { expect, test } from "vitest";
import {
	find,
	makeDocument,
	openFile,
	paragraphsIn,
	place,
	random,
	saveDocx,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { expectDisabled, fileOf } from "./support-pages.ts";

test("press.immersive-reader.open", async () => {
	const tool = await openFile(makeDocument(random("press.immersive-reader.open")).file);
	await tool.run("view.draft");
	await tool.run("view.immersive-reader");
	expect(tool.state().view).toBe("web-layout");
	expect(tool.state().immersiveReader).toMatchObject({
		...{ columnWidth: "moderate", pageColour: "none", lineFocus: "none" },
		...{ textSpacing: true, syllables: false },
	});
	await tool.run("view.immersive-reader");
	expect(tool.state().immersiveReader).toBeNull();
	expect(tool.state().view).toBe("draft");
});

test("press.immersive-reader.settings-kept-out", async () => {
	const report = makeDocument(random("press.immersive-reader.settings-kept-out"));
	const tool = await openFile(report.file);
	const spacing = () => paragraphsIn(tool).map((paragraph) => paragraph.spacing);
	const before = spacing();
	await tool.run("view.immersive-reader", { on: true });
	await tool.run("view.reader-column-width", { width: "narrow" });
	await tool.run("view.reader-page-colour", { colour: "sepia" });
	await tool.run("view.line-focus", { lines: 3 });
	await tool.run("view.text-spacing", { on: false });
	expect(tool.state().immersiveReader).toMatchObject({
		...{ columnWidth: "narrow", pageColour: "sepia", lineFocus: 3, textSpacing: false },
	});
	expect(tool.state().document.unsaved).toBe(false);
	expect(tool.state().undo).toEqual([]);
	expect(spacing()).toEqual(before);
	const saved = await saveDocx(tool);
	expect(textsIn(saved)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(paragraphsIn(saved).flatMap((each) => each.runs.flatMap((run) => run.own))).not.toContain(
		"w:spacing",
	);
	expect(find(saved.document, "w:background")).toBeUndefined();
});

test("press.immersive-reader.syllables", async () => {
	const values = random("press.immersive-reader.syllables");
	// English words of several syllables, which the patterns certainly part.
	const text = values.pick(["Introduction", "Interpretation", "Conversation", "Configuration"]);
	const blocks = [
		{ text: `${word(values)} ${word(values).toLowerCase()}`, style: "Title" },
		{ text, style: "Heading 1" },
		`${word(values)}.`,
	];
	const tool = await openFile(fileOf(values, { blocks }));
	await tool.run("view.immersive-reader", { on: true });
	await place(tool, 2);
	expect(tool.state().immersiveReader?.paragraphs[1]).toBe(text);
	await tool.run("view.syllables", { on: true });
	const drawn = tool.state().immersiveReader?.paragraphs[1] ?? "";
	expect(drawn).toContain("\u00B7");
	expect(drawn.replaceAll("\u00B7", "")).toBe(text);
	expect(textAt(tool, 2)).toBe(text);
});

test("press.immersive-reader.disabled", async () => {
	const tool = await openFile(makeDocument(random("press.immersive-reader.disabled")).file);
	const settings = [
		...["view.reader-column-width", "view.reader-page-colour", "view.line-focus"],
		...["view.text-spacing", "view.syllables"],
	];
	expectDisabled(tool, settings);
	await tool.run("view.immersive-reader", { on: true });
	expectDisabled(tool, settings, false);
	await tool.run("view.print-layout");
	expectDisabled(tool, settings);
});
