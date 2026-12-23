import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	isOn,
	makeDocument,
	makeLine,
	numberAt,
	openFile,
	openFixture,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	styleNamed,
	stylesIn,
	TOLERANCE,
	textAt,
	word,
} from "./support.ts";
import {
	defaultsOf,
	expectStyledAlone,
	randomHex,
	sizesAt,
	withParagraphs,
} from "./support-styles.ts";

test("press.edit-styles.create", async () => {
	const values = random("press.edit-styles.create");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const size = values.int(13, 18);
	const name = word(values, [text]);
	const tool = await openFile(
		withParagraphs(line, { 1: { align: "right", text: [{ text, size }] } }),
	);
	await place(tool, 1, values.int(1, text.length - 1));
	await tool.run("style.create", { name });
	expect(paragraphAt(tool, 1)).toMatchObject({ style: name, align: "right" });
	expect(sizesAt(tool, 1)).toEqual([size]);
	expect(textAt(tool, 1)).toBe(text);
	const docx = await saveDocx(tool);
	expect(paragraphAt(docx, 1).style).toBe(name);
	expectStyledAlone(paragraphAt(docx, 1));
	const style = styleNamed(docx, name);
	expect(style).toMatchObject({ type: "paragraph", custom: true, basedOn: "Normal" });
	expect(style.link).toBe(`${name} Char`);
	expect(["right", "end"]).toContain(find(style.xml, "w:pPr/w:jc")?.attributes["w:val"]);
	expect(numberAt(find(style.xml, "w:rPr/w:sz"), "w:val")).toBe(size * 2);
	expect(isOn(find(style.xml, "w:qFormat"))).toBe(true);
});

test("press.edit-styles.modify", async () => {
	const values = random("press.edit-styles.modify");
	const report = makeDocument(values);
	const [size, colour] = [values.int(22, 30), randomHex(values)];
	const tool = await openFile(report.file);
	await tool.run("style.modify", {
		style: "Heading 1",
		settings: { font: { size, colour }, next: "Heading 2" },
	});
	await placeAtEnd(tool, 6);
	await tool.run("text.type", { text: "\n" });
	const docx = await saveDocx(tool);
	for (const number of [2, 6]) {
		const { runs, style } = paragraphAt(tool, number);
		expect(style).toBe("Heading 1");
		expect(textAt(tool, number)).toBe(report.paragraph(number).text);
		for (const run of runs) expect(run).toMatchObject({ size, colour: { hex: colour } });
		expectStyledAlone(paragraphAt(docx, number));
	}
	expect(paragraphAt(tool, 4).style).toBe("Heading 2");
	for (const run of paragraphAt(tool, 4).runs) {
		expect(run).toMatchObject({ size: 16, colour: { theme: "Accent 1, Darker 25%" } });
	}
	expect(paragraphAt(tool, 7).style).toBe("Heading 2");
	expect(textAt(tool, 7)).toBe("");
});

test("press.edit-styles.based-on", async () => {
	const values = random("press.edit-styles.based-on");
	const report = makeDocument(values);
	const [size, after] = [values.pick([9, 10, 11, 13, 14]), values.int(0, 5)];
	const tool = await openFile(report.file);
	await tool.run("style.modify", {
		style: "Normal",
		settings: { font: { size }, paragraph: { after } },
	});
	for (const number of [3, 5, 7, 8, 9, 10, 11]) {
		expect(sizesAt(tool, number), `paragraph ${number}`).toEqual([size]);
		expectNear(paragraphAt(tool, number).spacing.after, after, TOLERANCE.length, "the space after");
	}
	for (const number of [2, 6]) {
		expect(sizesAt(tool, number), `paragraph ${number}`).toEqual([20]);
		expectNear(paragraphAt(tool, number).spacing.after, 4, TOLERANCE.length, "the heading's space");
	}
	const docx = await saveDocx(tool);
	const normal = styleNamed(docx, "Normal").xml;
	expect(numberAt(find(normal, "w:rPr/w:sz"), "w:val")).toBe(size * 2);
	expect(numberAt(find(normal, "w:pPr/w:spacing"), "w:after")).toBe(after * 20);
	expect(defaultsOf(docx)).toMatchObject({ size: 24, after: 160 });
	expect(
		await problemAfter(tool, () =>
			tool.run("style.modify", { style: "Normal", settings: { basedOn: "Heading 1" } }),
		),
	).toBe("A style cannot be based on itself or on a style based on it.");
});

test("press.edit-styles.update", async () => {
	const report = makeDocument(random("press.edit-styles.update"));
	const { style, text } = report.paragraph(2);
	const tool = await openFile(withParagraphs(report, { 2: { style, text, align: "centre" } }));
	await place(tool, 2);
	await tool.run("style.update", { style: "Heading 1" });
	const docx = await saveDocx(tool);
	expect(find(styleNamed(docx, "Heading 1").xml, "w:pPr/w:jc")?.attributes["w:val"]).toBe("center");
	for (const number of [2, 6]) {
		expect(paragraphAt(tool, number)).toMatchObject({ style: "Heading 1", align: "centre" });
		expect(paragraphAt(docx, number).own).not.toContain("w:jc");
	}
	expect(paragraphAt(tool, 4).align).toBe("left");
});

test("press.edit-styles.delete", async () => {
	const values = random("press.edit-styles.delete");
	const line = makeLine(values);
	const first = word(values);
	const name = word(values, [first]);
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("style.create", { name: first });
	await tool.run("style.rename", { style: first, name });
	await expect(tool.run("style.delete", { style: name })).rejects.toThrow(
		`Do you want to delete style ${name} from the document?`,
	);
	expect(stylesIn(tool)).toEqual([name]);
	await tool.run("style.delete", { style: name, answer: "delete" });
	expect(stylesIn(tool)).toEqual(["Normal"]);
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	const names = (await saveDocx(tool)).styles.map((style) => style.name);
	expect(names).not.toContain(name);
	expect(names).not.toContain(first);
	expect(
		await problemAfter(tool, () =>
			tool.run("style.delete", { style: "Heading 1", answer: "delete" }),
		),
	).toBe("Heading 1 is a built-in style and cannot be deleted.");
});

test("press.edit-styles.settings", async () => {
	const tool = await openFixture("fox.docx");
	await place(tool, 1);
	await expectSettings(tool, "press.edit-styles");
	expect((await dialogSettings(tool, "style.create")).name).toBe("Style1");
	await tool.run("style.create", { name: "Style1" });
	expect((await dialogSettings(tool, "style.create")).name).toBe("Style2");
});
