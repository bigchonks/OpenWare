import { expect, test } from "vitest";
import type { PressWordCount } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type BlockSpec,
	dialogSettings,
	expectSettings,
	makeChapters,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	type Press,
	placeAtEnd,
	random,
	SHAPES,
	select,
	shapes,
	word,
	writeDocx,
} from "./support.ts";
import { wordsText } from "./support-review.ts";

const count = async (tool: Press, args: Record<string, unknown> = {}): Promise<PressWordCount> =>
	(await tool.run("review.word-count", args)) as PressWordCount;

test("press.word-count.document", async () => {
	const values = random("press.word-count.document");
	const words = (some: number) => Array.from({ length: some }, () => word(values)).join(" ");
	const list = Array.from({ length: values.int(2, 4) }, () => words(values.int(1, 2)));
	const rows = Array.from({ length: values.int(2, 4) }, () => [words(1), words(2), "10"]);
	const texts = [words(2), words(values.int(5, 9)), words(values.int(3, 8))];
	const blocks: BlockSpec[] = [
		{ text: texts[0] ?? "", style: "Heading 1" },
		texts[1] ?? "",
		...list.map((text): BlockSpec => ({ text, list: "bullets" })),
		{ rows },
		texts[2] ?? "",
	];
	const all = [...texts, ...list, ...rows.flat()];
	const total = all.join(" ").split(" ").length;
	const tool = await openFile({ name: "counted.docx", bytes: writeDocx({ blocks }) });
	expect(await count(tool)).toMatchObject({
		pages: 1,
		words: total,
		characters: all.join("").replaceAll(" ", "").length,
		charactersWithSpaces: all.join("").length,
		paragraphs: all.length,
	});
	expect(tool.state().wordCount).toBe(wordsText(total));
});

test("press.word-count.selection", async () => {
	const values = random("press.word-count.selection");
	const report = makeDocument(values);
	const texts = [...report.paragraphs.map((paragraph) => paragraph.text), ...report.table.flat()];
	const total = texts.join(" ").split(" ").length;
	const chosen = values.int(1, 3);
	// Not the first word, so that the selection starts inside its line.
	const first = values.int(2, 5);
	const [from, to] = [report.word(3, first), report.word(3, first + chosen - 1)];
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 3, start: from.start, end: to.end });
	expect(await count(tool)).toMatchObject({
		pages: 1,
		words: chosen,
		characters: to.end - from.start - (chosen - 1),
		charactersWithSpaces: to.end - from.start,
		paragraphs: 1,
		lines: 1,
	});
	expect(tool.state().wordCount).toBe(`${chosen} of ${wordsText(total)}`);
});

test("press.word-count.text-boxes", async () => {
	const values = random("press.word-count.text-boxes");
	const words = (some: number) => Array.from({ length: some }, () => word(values)).join(" ");
	const [inBody, inBox] = [values.int(1, 4), values.int(1, 4)];
	const objects = SHAPES.map((shape) =>
		shape.name === "Text Box 3" ? { ...shape, text: [words(inBox)] } : shape,
	);
	const bytes = writeDocx(shapes(words(inBody), objects));
	const tool = await openFile({ name: "counted.docx", bytes });
	expect((await count(tool)).words).toBe(inBody + inBox);
	expect(tool.state().wordCount).toBe(wordsText(inBody + inBox));
	expect((await count(tool, { includeNotes: false })).words).toBe(inBody);
	expect(tool.state().wordCount).toBe(wordsText(inBody));
});

test("press.word-count.typing", async () => {
	const values = random("press.word-count.typing");
	const line = makeLine(values);
	const typed = Array.from({ length: values.int(2, 6) }, () => word(values));
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	const before = line.paragraph(1).words.length;
	expect(tool.state().wordCount).toBe(wordsText(before));
	await tool.run("text.type", { text: ` ${typed.join(" ")}.` });
	expect(tool.state().wordCount).toBe(wordsText(before + typed.length));
});

test("press.word-count.pages", async () => {
	const values = random("press.word-count.pages");
	const book = makeChapters(values, values.int(4, 6));
	const touched = values.int(2, book.count - 1);
	const heading = 4 * touched - 3;
	const tool = await openFile(book.file);
	expect((await count(tool)).pages).toBe(book.count);
	const end = book.paragraph(heading).text.length;
	await select(tool, { paragraph: 1, start: 0, to: heading, end });
	expect((await count(tool)).pages).toBe(touched);
});

test("press.word-count.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.word-count");
	expect(await dialogSettings(tool, "review.word-count")).toMatchObject({ includeNotes: true });
});
