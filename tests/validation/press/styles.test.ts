import { expect, test } from "vitest";
import {
	expectNear,
	find,
	isOn,
	makeDocument,
	makeLine,
	makeShapes,
	numberAt,
	openFile,
	openFixture,
	paragraphAt,
	place,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	selectObjects,
	selectText,
	styleNamed,
	stylesIn,
	TOLERANCE,
	textAt,
	word,
} from "./support.ts";
import { defaultsOf, expectStyledAlone, sizesAt, withParagraphs } from "./support-styles.ts";

test("press.styles.heading", async () => {
	const values = random("press.styles.heading");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await place(tool, 1, values.int(0, text.length));
	await tool.run("style.apply", { style: "Heading 1" });
	const paragraph = paragraphAt(tool, 1);
	expect(paragraph.style).toBe("Heading 1");
	expect(textAt(tool, 1)).toBe(text);
	expect(sizesAt(tool, 1)).toEqual([20]);
	expect(paragraph.runs.every((run) => run.font === "Inter")).toBe(true);
	expectNear(paragraph.spacing.before, 18, TOLERANCE.length, "the space before");
	expectNear(paragraph.spacing.after, 4, TOLERANCE.length, "the space after");
	expect(tool.state().styleBox).toBe("Heading 1");
	const saved = paragraphAt(await saveDocx(tool), 1);
	expect(saved.styleId).toBe("Heading1");
	expectStyledAlone(saved);
	expect(numberAt(saved.properties["w:outlineLvl"], "w:val")).toBe(0);
});

test("press.styles.keys", async () => {
	const values = random("press.styles.keys");
	const report = makeDocument(values);
	const styles = report.paragraphs.map((paragraph) => paragraph.style);
	const withTenth = (style: string) => styles.map((each, index) => (index === 9 ? style : each));
	const tool = await openFile(report.file);
	await place(tool, 10, values.int(0, report.paragraph(10).text.length));
	for (const level of [1, 3, 2]) {
		await tool.run("style.heading", { level });
		expect(stylesIn(tool)).toEqual(withTenth(`Heading ${level}`));
	}
	await tool.run("style.list-bullet");
	expect(stylesIn(tool)).toEqual(withTenth("List Bullet"));
	expect(paragraphAt(tool, 10).list?.label).toBe("•");
	expectNear(paragraphAt(tool, 10).indent.left, 18, TOLERANCE.length, "the left indent");
	await tool.run("style.normal");
	expect(stylesIn(tool)).toEqual(styles);
	expect(paragraphAt(tool, 10).list).toBeNull();
});

test("press.styles.own-formatting", async () => {
	const values = random("press.styles.own-formatting");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const kept = line.word(1, values.int(2, 6));
	const file = withParagraphs(line, {
		1: {
			align: "centre",
			text: [
				{ text: text.slice(0, kept.start), italic: true },
				{ text: kept.text, italic: true, bold: true },
				{ text: text.slice(kept.end), italic: true },
			],
		},
	});
	const tool = await openFile(file);
	await place(tool, 1, values.int(0, text.length));
	await tool.run("style.apply", { style: "Heading 2" });
	const paragraph = paragraphAt(tool, 1);
	expect(paragraph.style).toBe("Heading 2");
	expect(paragraph.align).toBe("left");
	expect(textAt(tool, 1)).toBe(text);
	expect(paragraph.runs.some((run) => run.italic)).toBe(false);
	expect(runsBetween(paragraph, kept.start, kept.end).every((run) => run.bold)).toBe(true);
});

test("press.styles.part", async () => {
	const values = random("press.styles.part");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const heading = line.word(1, values.int(2, 3));
	const strong = line.word(1, values.int(5, 7));
	const tool = await openFile(line.file);
	await selectText(tool, 1, heading.text);
	await tool.run("style.apply", { style: "Heading 1" });
	await place(tool, 1, strong.start + 2);
	await tool.run("style.apply", { style: "Strong" });
	expect(paragraphAt(tool, 1).style).toBe("Normal");
	for (const source of [tool, await saveDocx(tool)]) {
		const paragraph = paragraphAt(source, 1);
		const part = (start: number, end: number) =>
			runsBetween<{ text: string; style: string | null; size: number; bold: boolean }>(
				paragraph,
				start,
				end,
			);
		for (const run of part(heading.start, heading.end)) {
			expect(run).toMatchObject({ style: "Heading 1 Char", size: 20 });
		}
		for (const run of part(strong.start, strong.end)) {
			expect(run).toMatchObject({ style: "Strong", bold: true });
		}
		const others = [
			...part(0, heading.start),
			...part(heading.end, strong.start),
			...part(strong.end, text.length),
		];
		for (const run of others) expect(run).toMatchObject({ style: null, size: 12, bold: false });
	}
});

test("press.styles.definitions", async () => {
	const report = makeDocument(random("press.styles.definitions"));
	const tool = await openFile(report.file);
	const docx = await saveDocx(tool);
	expect(defaultsOf(docx)).toMatchObject({ size: 24, after: 160, line: 278 });
	const normal = styleNamed(docx, "Normal").xml;
	const spacing = find(normal, "w:pPr/w:spacing")?.attributes ?? {};
	expect(find(normal, "w:rPr/w:sz")).toBeUndefined();
	expect([spacing["w:after"], spacing["w:line"]]).toEqual([undefined, undefined]);
	const heading = styleNamed(docx, "Heading 1");
	expect(heading).toMatchObject({ basedOn: "Normal", next: "Normal" });
	const own = (path: string) => find(heading.xml, path);
	expect(own("w:link")?.attributes["w:val"]).toBe("Heading1Char");
	expect(numberAt(own("w:rPr/w:sz"), "w:val")).toBe(40);
	expect(numberAt(own("w:pPr/w:spacing"), "w:before")).toBe(360);
	expect(numberAt(own("w:pPr/w:spacing"), "w:after")).toBe(80);
	expect(isOn(own("w:pPr/w:keepNext"))).toBe(true);
	expect(numberAt(own("w:pPr/w:outlineLvl"), "w:val")).toBe(0);
	const colour = own("w:rPr/w:color")?.attributes;
	expect(colour?.["w:themeColor"]).toBe("accent1");
	expect(colour?.["w:themeShade"]?.toUpperCase()).toBe("BF");
});

test("press.styles.problem", async () => {
	const values = random("press.styles.problem");
	const shapes = makeShapes(values);
	const name = word(values);
	const tool = await openFixture("fox.docx");
	await place(tool, 1);
	expect(await problemAfter(tool, () => tool.run("style.apply", { style: name }))).toBe(
		`There is no style named ${name}.`,
	);
	expect(stylesIn(tool)).toEqual(["Normal"]);
	await tool.open([shapes.file]);
	await selectObjects(tool, "Rectangle 1");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["style.apply", "style.heading", "style.normal", "style.list-bullet"]),
	);
	await tool.run("style.heading", { level: 1 }).catch(() => undefined);
	expect(stylesIn(tool)).toEqual(["Normal"]);
});
