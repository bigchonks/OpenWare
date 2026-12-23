import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	type ParagraphSpec,
	paragraphAt,
	place,
	type RunSpec,
	random,
	runsBetween,
	selectText,
} from "./support.ts";
import { withParagraphs } from "./support-styles.ts";

/** The runs of `text` in which the words between the offsets given are formatted. */
function formatted(
	text: string,
	words: readonly { readonly start: number; readonly end: number }[],
	format: Omit<RunSpec, "text">,
): NonNullable<ParagraphSpec["text"]> {
	const cuts = [0, ...words.flatMap(({ start, end }) => [start, end]), text.length];
	return cuts.slice(1).map((end, index) => {
		const part = text.slice(cuts[index], end);
		return index % 2 === 1 ? { text: part, ...format } : part;
	});
}

test("press.reveal-formatting.entries", async () => {
	const report = makeDocument(random("press.reveal-formatting.entries"));
	const { style, text } = report.paragraph(2);
	const tool = await openFile(withParagraphs(report, { 2: { style, text, align: "centre" } }));
	await place(tool, 2, 1);
	await tool.run("format.reveal-formatting", { on: true });
	expect(tool.state().taskPane).toBe("Reveal Formatting");
	await tool.run("format.reveal-formatting", { on: true, distinguishSource: true });
	const entries = tool.state().revealFormatting?.entries ?? [];
	const about = (label: string) => entries.filter((entry) => entry.label === label);
	expect(about("Size")).toMatchObject([{ value: "20 pt", source: "Heading 1" }]);
	expect(about("Line spacing")).toMatchObject([
		{ value: "Multiple 1.16", source: "Document Defaults" },
	]);
	expect(about("Alignment")).toMatchObject([{ value: "Centred", source: "Direct Formatting" }]);
	expect(about("Outline level")).toMatchObject([{ value: "Level 1", source: "Heading 1" }]);
});

test("press.reveal-formatting.compare", async () => {
	const values = random("press.reveal-formatting.compare");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const [first, plain, last] = [line.word(1, 2), line.word(1, 4), line.word(1, values.int(5, 7))];
	const tool = await openFile(
		withParagraphs(line, { 1: { text: formatted(text, [first, last], { bold: true }) } }),
	);
	await selectText(tool, 1, first.text);
	await tool.run("format.reveal-formatting", { on: true });
	await tool.run("format.reveal-formatting", { on: true, compare: true });
	await selectText(tool, 1, plain.text);
	const compared = tool.state().revealFormatting;
	expect(compared?.entries).toMatchObject([{ label: "Font", value: "Bold -> Not Bold" }]);
	expect(compared?.message).toBeNull();
	await selectText(tool, 1, last.text);
	expect(tool.state().revealFormatting).toMatchObject({
		entries: [],
		message: "No formatting differences",
	});
});

test("press.reveal-formatting.inspector", async () => {
	const values = random("press.reveal-formatting.inspector");
	const report = makeDocument(values);
	const { text } = report.paragraph(3);
	const chosen = report.word(3, values.int(2, 8));
	const runs = formatted(text, [chosen], { style: "Strong", underline: "single" });
	const tool = await openFile(withParagraphs(report, { 3: { text: runs, align: "centre" } }));
	await selectText(tool, 3, chosen.text);
	await tool.run("style.inspector", { on: true });
	expect(tool.state().styleInspector).toEqual({
		paragraphStyle: "Normal",
		paragraphFormatting: "Plus: Centred",
		characterStyle: "Strong",
		characterFormatting: "Plus: Underline",
	});
});

test("press.reveal-formatting.clear", async () => {
	const values = random("press.reveal-formatting.clear");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const chosen = line.word(1, values.int(2, 6));
	const runs = formatted(text, [chosen], { style: "Strong", underline: "single" });
	const tool = await openFile(
		withParagraphs(line, { 1: { style: "Heading 1", align: "centre", text: runs } }),
	);
	const formats = () =>
		runsBetween(paragraphAt(tool, 1), chosen.start, chosen.end).map(({ style, underline }) => ({
			style,
			underline,
		}));
	await selectText(tool, 1, chosen.text);
	await tool.run("style.clear-layer", { layer: "character-formatting" });
	for (const run of formats()) expect(run).toEqual({ style: "Strong", underline: "none" });
	expect(paragraphAt(tool, 1)).toMatchObject({ style: "Heading 1", align: "centre" });
	await tool.run("style.clear-layer", { layer: "paragraph-formatting" });
	expect(paragraphAt(tool, 1)).toMatchObject({ style: "Heading 1", align: "left" });
	for (const run of formats()) expect(run.style).toBe("Strong");
});

test("press.reveal-formatting.settings", async () => {
	const tool = await openFixture("fox.docx");
	await place(tool, 1);
	await expectSettings(tool, "press.reveal-formatting");
	expect(await dialogSettings(tool, "format.reveal-formatting")).toMatchObject({
		distinguishSource: false,
	});
});
