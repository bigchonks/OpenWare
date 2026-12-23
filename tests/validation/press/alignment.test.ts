import { expect, test } from "vitest";
import {
	find,
	makeDocument,
	makeLine,
	makeShapes,
	openFile,
	openFixture,
	paragraphAt,
	place,
	random,
	saveDocx,
	select,
	selectObjects,
	textAt,
} from "./support.ts";

const COMMANDS = ["align-left", "align-centre", "align-right", "justify", "distribute"].map(
	(name) => `paragraph.${name}`,
);

test("press.alignment.centre", async () => {
	const values = random("press.alignment.centre");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await place(tool, 1, values.int(3, 20));
	await tool.run("paragraph.align-centre");
	expect(paragraphAt(tool, 1)).toMatchObject({ align: "centre", style: "Normal" });
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	expect(tool.state().pressed).toContain("Centre");
	expect(tool.state().pressed).not.toContain("Align Left");
	const saved = paragraphAt(await saveDocx(tool), 1);
	expect(find(saved.xml, "w:pPr/w:jc")?.attributes["w:val"]).toBe("center");
});

test("press.alignment.scope", async () => {
	const values = random("press.alignment.scope");
	const report = makeDocument(values);
	const [first, last] = [report.word(3, values.int(2, 6)), report.word(5, values.int(2, 5))];
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 3, start: first.start, to: 5, end: last.end });
	await tool.run("paragraph.align-right");
	const aligned = [2, 3, 4, 5, 6].map((number) => paragraphAt(tool, number).align);
	expect(aligned).toEqual(["left", "right", "right", "right", "left"]);
});

test("press.alignment.twice", async () => {
	const report = makeDocument(random("press.alignment.twice"));
	const tool = await openFile(report.file);
	const aligned = () => [3, 4, 5].map((number) => paragraphAt(tool, number).align);
	await place(tool, 5);
	await tool.run("paragraph.justify");
	await place(tool, 3);
	await tool.run("paragraph.justify");
	expect(aligned()).toEqual(["justified", "left", "justified"]);
	const saved = paragraphAt(await saveDocx(tool), 3);
	expect(find(saved.xml, "w:pPr/w:jc")?.attributes["w:val"]).toBe("both");
	await tool.run("paragraph.justify");
	expect(aligned()).toEqual(["left", "left", "justified"]);
	await select(tool, { paragraph: 3, start: 0, to: 5 });
	await tool.run("paragraph.justify");
	expect(aligned()).toEqual(["justified", "justified", "justified"]);
});

test("press.alignment.distribute", async () => {
	const tool = await openFile(makeLine(random("press.alignment.distribute")).file);
	await place(tool, 1);
	await tool.run("paragraph.distribute");
	expect(paragraphAt(tool, 1).align).toBe("distributed");
	const spread = paragraphAt(await saveDocx(tool), 1);
	expect(find(spread.xml, "w:pPr/w:jc")?.attributes["w:val"]).toBe("distribute");
	await tool.run("paragraph.align-left");
	expect(paragraphAt(tool, 1).align).toBe("left");
	const left = paragraphAt(await saveDocx(tool), 1);
	expect([undefined, "left", "start"]).toContain(find(left.xml, "w:pPr/w:jc")?.attributes["w:val"]);
});

test("press.alignment.objects", async () => {
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	await tool.run("paragraph.align-centre");
	expect([1, 2, 3].map((number) => paragraphAt(tool, number).align)).toEqual([
		"left",
		"centre",
		"left",
	]);
	await tool.open([makeShapes(random("press.alignment.objects")).file]);
	await selectObjects(tool, "Rectangle 1");
	expect(tool.state().disabled).toEqual(expect.arrayContaining(COMMANDS));
	await tool.run("paragraph.align-centre").catch(() => undefined);
	expect(paragraphAt(tool, 1).align).toBe("left");
});
