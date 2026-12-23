import { expect, test } from "vitest";
import {
	type Docx,
	type DocxRun,
	dialogSettings,
	expectSettings,
	find,
	makeDocument,
	makeLine,
	openFile,
	paragraphAt,
	place,
	random,
	runsBetween,
	saveDocx,
	select,
	selectText,
} from "./support.ts";
import { type Border, borderOf, bordersOf, isPlain } from "./support-paragraph.ts";

const own = (run: DocxRun, name: string) => find(run.xml, `w:rPr/${name}`);

/** The runs of paragraph 1 of a saved file in a word's offsets, and those outside it. */
function runsOf(docx: Docx, at: { readonly start: number; readonly end: number }) {
	const paragraph = paragraphAt(docx, 1);
	const inside = runsBetween(paragraph, at.start, at.end);
	const before = runsBetween(paragraph, 0, at.start);
	return { inside, outside: [...before, ...runsBetween(paragraph, at.end, paragraph.text.length)] };
}

const LINE: Border = { line: "single", size: 4, space: 1, colour: "auto" };
const SIDE: Border = { ...LINE, space: 4 };

test("press.borders-shading.shading", async () => {
	const values = random("press.borders-shading.shading");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("format.shading", { colour: "Accent 1, Lighter 80%" });
	await selectText(tool, 1, chosen.text);
	await tool.run("format.shading", { colour: "Yellow" });
	const docx = await saveDocx(tool);
	expect(find(paragraphAt(docx, 1).xml, "w:pPr/w:shd")?.attributes).toMatchObject({
		...{ "w:val": "clear", "w:themeFill": "accent1", "w:themeFillTint": "33" },
	});
	const { inside, outside } = runsOf(docx, chosen);
	for (const run of inside) {
		expect(own(run, "w:shd")?.attributes["w:fill"]?.toUpperCase()).toBe("FFFF00");
	}
	expect(outside.every((run) => isPlain(own(run, "w:shd")))).toBe(true);
});

test("press.borders-shading.sides", async () => {
	const tool = await openFile(makeLine(random("press.borders-shading.sides")).file);
	await place(tool, 1);
	await tool.run("format.borders");
	expect(bordersOf(paragraphAt(await saveDocx(tool), 1))).toEqual({ bottom: LINE });
	await tool.run("format.borders", { border: "left" });
	await tool.run("format.borders", { border: "bottom" });
	expect(bordersOf(paragraphAt(await saveDocx(tool), 1))).toEqual({ left: SIDE });
});

test("press.borders-shading.several", async () => {
	const tool = await openFile(makeDocument(random("press.borders-shading.several")).file);
	const box = { top: LINE, left: SIDE, bottom: LINE, right: SIDE };
	const saved = async () => {
		const docx = await saveDocx(tool);
		return [2, 3, 4, 5, 6].map((number) => bordersOf(paragraphAt(docx, number)));
	};
	await select(tool, { paragraph: 3, start: 0, to: 5 });
	await tool.run("format.borders", { border: "outside" });
	expect(await saved()).toEqual([{}, box, box, box, {}]);
	await tool.run("format.borders", { border: "inside-horizontal" });
	const [above, third, fourth, fifth, below] = await saved();
	for (const borders of [third, fourth, fifth]) {
		expect(borders).toMatchObject({ ...box, between: { line: "single" } });
	}
	expect([above, below]).toEqual([{}, {}]);
});

test("press.borders-shading.text", async () => {
	const values = random("press.borders-shading.text");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("format.borders", { border: "outside" });
	const boxed = await saveDocx(tool);
	const { inside, outside } = runsOf(boxed, chosen);
	for (const run of inside) {
		expect(borderOf(own(run, "w:bdr"))).toMatchObject({ line: "single", size: 4 });
	}
	expect(outside.map((run) => borderOf(own(run, "w:bdr"))).filter(Boolean)).toEqual([]);
	expect(bordersOf(paragraphAt(boxed, 1))).toEqual({});
	await tool.run("format.borders", { border: "no-border" });
	const plain = await saveDocx(tool);
	const { runs } = paragraphAt(plain, 1);
	expect(runs.map((run) => borderOf(own(run, "w:bdr"))).filter(Boolean)).toEqual([]);
	expect(bordersOf(paragraphAt(plain, 1))).toEqual({});
});

test("press.borders-shading.dialog", async () => {
	const values = random("press.borders-shading.dialog");
	const width = values.pick(["0.75", "1.5", "2.25", "3"]);
	const top = values.int(5, 20);
	const colour = values.int(0x100000, 0xffffff).toString(16).toUpperCase();
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	await tool.run("format.borders-shading", {
		...{ setting: "Box", style: "Double solid lines", width, colour: `#${colour}` },
		...{ fromText: { top }, fill: "Accent 2", pattern: "20%" },
	});
	const saved = paragraphAt(await saveDocx(tool), 1);
	const line = { line: "double", size: Number(width) * 8, colour };
	const borders = bordersOf(saved);
	expect(Object.keys(borders).sort()).toEqual(["bottom", "left", "right", "top"]);
	for (const border of Object.values(borders)) expect(border).toMatchObject(line);
	expect([borders.top?.space, borders.bottom?.space]).toEqual([top, 1]);
	expect(find(saved.xml, "w:pPr/w:shd")?.attributes).toMatchObject({
		...{ "w:val": "pct20", "w:themeFill": "accent2" },
	});
});

test("press.borders-shading.settings", async () => {
	const tool = await openFile(makeLine(random("press.borders-shading.settings")).file);
	await place(tool, 1);
	await expectSettings(tool, "press.borders-shading");
	const opened = await dialogSettings(tool, "format.borders-shading");
	expect(opened).toMatchObject({
		...{ setting: "None", style: "Single solid line", colour: "Automatic" },
		...{ fill: "No Colour", pattern: "Clear", applyTo: "Paragraph" },
	});
	expect(Number(opened.width)).toBe(0.5);
});
