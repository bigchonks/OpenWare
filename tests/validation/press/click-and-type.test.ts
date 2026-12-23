import { expect, test } from "vitest";
import {
	expectNear,
	findAll,
	makeLine,
	numberAt,
	openFile,
	paragraphAt,
	random,
	saveDocx,
	stylesIn,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";

test("press.click-and-type.centre", async () => {
	const values = random("press.click-and-type.centre");
	const line = makeLine(values);
	const typed = word(values);
	const tool = await openFile(line.file);
	const place = { page: 1, left: values.int(275, 320), top: values.int(400, 650) };
	await tool.run("text.click-and-type", place);
	await tool.run("text.type", { text: typed });
	const texts = textsIn(tool);
	const between = texts.slice(1, -1);
	expect(texts[0]).toBe(line.paragraph(1).text);
	expect(between.length, "the paragraphs between").toBeGreaterThanOrEqual(3);
	expect(between).toEqual(between.map(() => ""));
	expect(texts.at(-1)).toBe(typed);
	expect(stylesIn(tool)).toEqual(texts.map(() => "Normal"));
	expect(paragraphAt(tool, 1).align).toBe("left");
	expect(paragraphAt(tool, texts.length).align).toBe("centre");
	expect(tool.state().pages).toHaveLength(1);
});

test("press.click-and-type.tab", async () => {
	const values = random("press.click-and-type.tab");
	const line = makeLine(values);
	const typed = word(values);
	const left = values.pick([values.int(120, 240), values.int(350, 460)]);
	const tool = await openFile(line.file);
	await tool.run("text.click-and-type", { page: 1, left, top: values.int(250, 600) });
	await tool.run("text.type", { text: typed });
	const last = textsIn(tool).length;
	expect(textAt(tool, last)).toBe(`\t${typed}`);
	expect(paragraphAt(tool, last).align).toBe("left");
	const written = paragraphAt(await saveDocx(tool), last);
	const stops = findAll(written.xml, "w:pPr/w:tabs/w:tab").filter(
		(stop) => stop.attributes["w:val"] !== "clear",
	);
	expect(stops, "the tab stops").toHaveLength(1);
	expect(stops[0]?.attributes["w:val"]).toMatch(/^(left|start)$/);
	const position = (numberAt(stops[0], "w:pos") ?? Number.NaN) / 20;
	expectNear(position, left - 72, TOLERANCE.length, "the tab stop");
});

test("press.click-and-type.over-text", async () => {
	const values = random("press.click-and-type.over-text");
	const line = makeLine(values);
	const click = { page: 1, left: values.int(275, 320), top: values.int(400, 650) };
	const margin = { page: 1, left: values.int(5, 60), top: values.int(5, 60) };
	const tool = await openFile(line.file);
	const unchanged = () => {
		expect(textsIn(tool)).toEqual([line.paragraph(1).text]);
		expect(tool.state().undo).toEqual([]);
	};
	await tool.run("text.click-and-type", margin).catch(() => undefined);
	unchanged();
	await tool.run("file.options", { clickAndType: false });
	await tool.run("text.click-and-type", click).catch(() => undefined);
	unchanged();
});
