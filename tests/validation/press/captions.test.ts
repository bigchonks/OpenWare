import { expect, test } from "vitest";
import {
	type BlockSpec,
	blocksIn,
	dialogSettings,
	expectSettings,
	fixture,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	selectObjects,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { captionOf, codesOf, enabling, plainCode, withAdditions } from "./support-references.ts";

test("press.captions.picture", async () => {
	const values = random("press.captions.picture");
	const [above, below] = [`${word(values)}.`, `${word(values)}.`];
	const text = ` ${word(values)} ${word(values).toLowerCase()}`;
	const picture = { name: "Picture 1", width: 300, height: 225, picture: fixture("photo.png") };
	const blocks = [above, { text: [{ object: picture }] }, below];
	const tool = await openFile({ name: "picture.docx", bytes: writeDocx({ blocks }) });
	await selectObjects(tool, "Picture 1");
	await tool.run("reference.caption", { text });
	expect(textsIn(tool)).toEqual([above, "\uFFFC", `Figure 1${text}`, below]);
	expect(paragraphAt(tool, 3).style).toBe("Caption");
	const { fields } = await saveDocx(tool);
	expect(fields).toHaveLength(1);
	expect(plainCode(fields[0]?.code ?? "")).toBe("SEQ Figure \\* ARABIC");
	expect(fields[0]).toMatchObject({ result: "1", paragraph: 3, start: 7 });
});

test("press.captions.table", async () => {
	const values = random("press.captions.table");
	const report = makeDocument(values);
	const cell = { table: 1, row: values.int(1, 3), column: values.int(1, 3) };
	const text = `: ${word(values)}`;
	const tool = await openFile(report.file);
	await place(tool, 1, 0, cell);
	await tool.run("reference.caption", { label: "Table", position: "Above selected item", text });
	expect(textAt(tool, 11)).toBe(`Table 1${text}`);
	expect(paragraphAt(tool, 11).style).toBe("Caption");
	expect(textAt(tool, 12)).toBe(report.paragraph(11).text);
	const kinds = blocksIn(tool).map((block) => block.kind);
	expect(kinds.indexOf("table")).toBe(11);
});

test("press.captions.renumber", async () => {
	const report = makeDocument(random("press.captions.renumber"));
	const tool = await openFile(withAdditions(report, { 10: { after: [captionOf("Figure", 1)] } }));
	await placeAtEnd(tool, 3);
	await tool.run("reference.caption", { label: "Figure" });
	expect([textAt(tool, 4), textAt(tool, 12)]).toEqual(["Figure 1", "Figure 2"]);
	await select(tool, { paragraph: 4, start: 0, to: 5, end: 0 });
	await tool.run("text.delete");
	expect(textAt(tool, 4)).toBe(report.paragraph(4).text);
	expect(textAt(tool, 11)).toBe("Figure 2");
	await tool.run("select.all");
	await tool.run("field.update");
	expect(textAt(tool, 11)).toBe("Figure 1");
});

test("press.captions.chapter", async () => {
	const values = random("press.captions.chapter");
	const report = makeDocument(values);
	const [from, chapter] = values.pick([
		[3, 1],
		[5, 1],
		[10, 2],
	] as const);
	const numbered = report.spec.blocks.map((block): BlockSpec => {
		if (typeof block === "string" || !("style" in block) || "rows" in block) return block;
		const level = ["Heading 1", "Heading 2"].indexOf(block.style ?? "") + 1;
		return level === 0 ? block : { ...block, list: "headings", level };
	});
	const headings = [
		{ format: "decimal", text: "%1", style: "Heading 1", left: 21.6, hanging: 21.6 },
		{ format: "decimal", text: "%1.%2", style: "Heading 2", left: 28.8, hanging: 28.8 },
	];
	const bytes = writeDocx({ blocks: numbered, lists: { headings } });
	const tool = await openFile({ name: report.file.name, bytes });
	await placeAtEnd(tool, from);
	await tool.run("reference.caption", { label: "Figure", includeChapter: true });
	// The hyphen may be one that no line breaks after.
	expect(textAt(tool, from + 1).replace("\u2011", "-")).toBe(`Figure ${chapter}-1`);
	expect(codesOf(tool)).toEqual(["STYLEREF 1 \\s", "SEQ Figure \\* ARABIC \\s 1"]);
	const line = makeLine(values);
	await tool.open([line.file]);
	await place(tool, 1);
	const caption = () => tool.run("reference.caption", { label: "Figure", includeChapter: true });
	expect(await problemAfter(tool, caption)).toBe(
		"Number the headings with a multilevel list first.",
	);
	expect(textsIn(tool)).toEqual([line.paragraph(1).text]);
});

test("press.captions.labels", async () => {
	const values = random("press.captions.labels");
	const line = makeLine(values);
	const label = word(values);
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("reference.new-caption-label", { label });
	await tool.run("reference.caption", { label });
	expect(textAt(tool, 2)).toBe(`${label} 1`);
	await placeAtEnd(tool, 2);
	await tool.run("reference.caption", { label, excludeLabel: true, format: "A, B, C, …" });
	const code = `SEQ ${label} \\* ALPHABETIC`;
	const texts = [line.paragraph(1).text, `${label} A`, "B"];
	expect(textsIn(tool)).toEqual(texts);
	expect(codesOf(tool)).toEqual([code, code]);
	await tool.run("reference.delete-caption-label", { label });
	expect(await problemAfter(tool, () => tool.run("reference.caption", { label }))).toBe(
		`There is no label ${label}.`,
	);
	expect(textsIn(tool)).toEqual(texts);
});

test("press.captions.settings", async () => {
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	const numbering = { includeChapter: true };
	const needs = { chapterStyle: numbering, separator: numbering };
	await expectSettings(enabling(tool, needs), "press.captions");
	expect(await dialogSettings(tool, "reference.caption")).toMatchObject({
		label: "Figure",
		position: "Below selected item",
		excludeLabel: false,
	});
});
