import { expect, test } from "vitest";
import {
	type DocxRun,
	descendants,
	makeLine,
	makeShapes,
	openFile,
	paragraphAt,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	effectColour,
	effectNumber,
	effectOf,
	formatted,
	openLine,
	runDisabled,
	savedRuns,
	selectWord,
	variant,
	wordsWhere,
} from "./support-text.ts";

test("press.text-effects.outline", async () => {
	const { values, line, tool } = await openLine("press.text-effects.outline");
	const chosen = line.word(1, values.int(2, 6));
	const accent = values.int(1, 6);
	const weight = values.pick([0.5, 1, 1.5, 2.25, 3]);
	const saved = async () => paragraphAt(await saveDocx(tool), 1);
	await selectWord(tool, chosen);
	await tool.run("text.outline", { colour: `Accent ${accent}`, weight, dash: "dash" });
	for (const run of savedRuns(await saved(), chosen)) {
		const outline = effectOf(run, "w14:textOutline");
		expect(effectNumber(outline, "w14:w")).toBe(weight * 12_700);
		expect(effectColour(outline)).toBe(`accent${accent}`);
		const [dash] = descendants(outline, "w14:prstDash");
		expect(dash?.attributes["w14:val"]).toBe("dash");
	}
	await tool.run("text.outline", { colour: "No Outline" });
	const outlined = (run: DocxRun) => effectOf(run, "w14:textOutline") !== undefined;
	expect(wordsWhere(await saved(), outlined)).toEqual([]);
});

test("press.text-effects.shadow", async () => {
	const { values, line, tool } = await openLine("press.text-effects.shadow");
	const chosen = line.word(1, values.int(2, 6));
	const accent = values.int(1, 6);
	const distance = values.int(5, 30);
	const shadows = async () => {
		const runs = savedRuns(paragraphAt(await saveDocx(tool), 1), chosen);
		return runs.map((run) => effectOf(run, "w14:shadow"));
	};
	await selectWord(tool, chosen);
	await tool.run("text.shadow-effect", { preset: "Offset: Bottom Right" });
	for (const shadow of await shadows()) {
		expect(effectNumber(shadow, "w14:blurRad")).toBe(50_800);
		expect(effectNumber(shadow, "w14:dist")).toBe(38_100);
		expect(effectNumber(shadow, "w14:dir")).toBe(2_700_000);
		expect(effectColour(shadow)).toBe("#000000");
	}
	await tool.run("text.shadow-effect", { colour: `Accent ${accent}`, distance });
	for (const shadow of await shadows()) {
		expect(effectNumber(shadow, "w14:blurRad")).toBe(50_800);
		expect(effectNumber(shadow, "w14:dist")).toBe(distance * 12_700);
		expect(effectColour(shadow)).toBe(`accent${accent}`);
	}
});

test("press.text-effects.reflection-glow", async () => {
	const { values, line, tool } = await openLine("press.text-effects.reflection-glow");
	const chosen = line.word(1, values.int(2, 6));
	const [size, accent] = [values.pick([5, 8, 11, 18]), values.int(1, 6)];
	await selectWord(tool, chosen);
	await tool.run("text.reflection", { preset: "Half Reflection: Touching" });
	await tool.run("text.glow", { preset: `Glow: ${size} pt; Accent colour ${accent}` });
	const paragraph = paragraphAt(await saveDocx(tool), 1);
	for (const name of ["w14:reflection", "w14:glow"]) {
		const shown = wordsWhere(paragraph, (run) => effectOf(run, name) !== undefined);
		expect(shown, name).toEqual([chosen.text]);
	}
	for (const run of savedRuns(paragraph, chosen)) {
		const reflection = effectOf(run, "w14:reflection");
		expect(effectNumber(reflection, "w14:dist")).toBe(0);
		expect(effectNumber(reflection, "w14:blurRad")).toBe(6350);
		const glow = effectOf(run, "w14:glow");
		expect(effectNumber(glow, "w14:rad")).toBe(size * 12_700);
		expect(effectColour(glow)).toBe(`accent${accent}`);
	}
});

test("press.text-effects.style", async () => {
	const values = random("press.text-effects.style");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const text = formatted(line.paragraph(1).text, { on: chosen, as: { bold: true } });
	const tool = await openFile(variant(line, { 1: { text } }));
	const saved = async () => savedRuns(paragraphAt(await saveDocx(tool), 1), chosen);
	await selectWord(tool, chosen);
	await tool.run("text.effect", { style: "Fill: Accent 2; Outline: Accent 2" });
	for (const run of await saved()) {
		expect(effectColour(effectOf(run, "w14:textFill"))).toBe("accent2");
		const outline = effectOf(run, "w14:textOutline");
		expect(effectNumber(outline, "w14:w")).toBe(9525);
		expect(effectColour(outline)).toBe("accent2");
	}
	await tool.run("text.effect", { style: "Clear Text Effects" });
	const effects = ["textFill", "textOutline", "shadow", "reflection", "glow"];
	for (const run of await saved()) {
		const left = effects.filter((name) => effectOf(run, `w14:${name}`) !== undefined);
		expect(left).toEqual([]);
		expect(run.bold).toBe(true);
	}
});

test("press.text-effects.disabled", async () => {
	const values = random("press.text-effects.disabled");
	const drawing = makeShapes(values);
	const [size, accent] = [values.pick([5, 8, 11, 18]), values.int(1, 6)];
	const preset = `Glow: ${size} pt; Accent colour ${accent}`;
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	expect(tool.state().disabled).toContain("text.glow");
	const { objects } = tool.state();
	await runDisabled(tool, "text.glow", { preset });
	expect(tool.state().objects).toEqual(objects);
	expect(tool.state().undo).toEqual([]);
	await selectObjects(tool, "Text Box 3");
	await tool.run("text.glow", { preset });
	const paragraph = paragraphAt(await saveDocx(tool), 1, { object: "Text Box 3" });
	for (const run of savedRuns(paragraph, { start: 0, end: drawing.note.length })) {
		const glow = effectOf(run, "w14:glow");
		expect(effectNumber(glow, "w14:rad")).toBe(size * 12_700);
		expect(effectColour(glow)).toBe(`accent${accent}`);
	}
});
