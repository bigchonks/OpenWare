import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	find,
	makeLine,
	numberAt,
	openFile,
	paragraphAt,
	problemAfter,
	random,
	saveDocx,
	styleNamed,
	textAt,
} from "./support.ts";
import {
	formatted,
	has,
	openLine,
	savedRuns,
	selectWord,
	stretches,
	variant,
	wordsWhere,
} from "./support-text.ts";

test("press.font-dialog.underline", async () => {
	const { values, line, tool } = await openLine("press.font-dialog.underline");
	const from = values.int(2, 5);
	const [first, last] = [line.word(1, from), line.word(1, from + 1)];
	const accent = values.int(1, 6);
	const underlines = async () => {
		const saved = paragraphAt(await saveDocx(tool), 1);
		const runs = savedRuns(saved, { start: first.start, end: last.end });
		const read = runs.map((run) => run.properties["w:u"]?.attributes ?? {});
		return {
			styles: [...new Set(read.map((each) => each["w:val"]))],
			colours: [...new Set(read.map((each) => each["w:themeColor"]))],
		};
	};
	await selectWord(tool, first, 1, last);
	await tool.run("text.underline-style", { style: "Double" });
	expect((await underlines()).styles).toEqual(["double"]);
	await tool.run("format.font", { underlineColour: `Accent ${accent}` });
	const colours = [`accent${accent}`];
	expect(await underlines()).toEqual({ styles: ["double"], colours });
	await tool.run("text.word-underline");
	expect(await underlines()).toEqual({ styles: ["words"], colours });
});

test("press.font-dialog.effects", async () => {
	const { values, line, text, tool } = await openLine("press.font-dialog.effects");
	const chosen = line.word(1, values.int(2, 6));
	const only = [[chosen.start, chosen.end]];
	const saved = async () => {
		const paragraph = paragraphAt(await saveDocx(tool), 1);
		expect(paragraph.text).toBe(text);
		const names = ["w:dstrike", "w:smallCaps", "w:caps", "w:vanish"];
		return names.map((name) => stretches(paragraph, has(name)));
	};
	await selectWord(tool, chosen);
	await tool.run("format.font", { doubleStrikethrough: true, smallCaps: true });
	expect(await saved()).toEqual([only, only, [], []]);
	await tool.run("text.all-caps");
	await tool.run("text.hidden");
	expect(await saved()).toEqual([only, [], only, only]);
	expect(textAt(tool, 1)).toBe(text);
});

test("press.font-dialog.spacing", async () => {
	const { values, line, tool } = await openLine("press.font-dialog.spacing");
	const chosen = line.word(1, values.int(2, 6));
	const settings = {
		scale: values.int(110, 200),
		spacing: "Expanded",
		spacingBy: values.int(1, 9),
		position: "Raised",
		positionBy: values.int(1, 9),
		kerning: true,
		kerningFrom: values.int(8, 40),
	};
	const saved = async (name: string) => {
		const runs = savedRuns(paragraphAt(await saveDocx(tool), 1), chosen);
		return [...new Set(runs.map((run) => numberAt(run.properties[name], "w:val")))];
	};
	await selectWord(tool, chosen);
	await tool.run("format.font", settings);
	expect(await saved("w:w")).toEqual([settings.scale]);
	expect(await saved("w:spacing")).toEqual([settings.spacingBy * 20]);
	expect(await saved("w:position")).toEqual([settings.positionBy * 2]);
	expect(await saved("w:kern")).toEqual([settings.kerningFrom * 2]);
	const problem = await problemAfter(tool, () => tool.run("format.font", { scale: 700 }));
	expect(problem).toBe("The number must be between 1 and 600.");
	expect(await saved("w:w")).toEqual([settings.scale]);
});

test("press.font-dialog.typography", async () => {
	const { values, line, tool } = await openLine("press.font-dialog.typography");
	const chosen = line.word(1, values.int(2, 6));
	const stylisticSet = values.int(1, 20);
	await selectWord(tool, chosen);
	await tool.run("format.font", {
		ligatures: "All",
		numberSpacing: "Tabular",
		numberForms: "Old-style",
		stylisticSet,
	});
	for (const { properties } of savedRuns(paragraphAt(await saveDocx(tool), 1), chosen)) {
		const value = (name: string) => properties[name]?.attributes["w14:val"];
		expect(value("w14:ligatures")).toBe("all");
		expect(value("w14:numSpacing")).toBe("tabular");
		expect(value("w14:numForm")).toBe("oldStyle");
		const sets = descendants(properties["w14:stylisticSets"], "w14:styleSet");
		expect(sets.map((set) => numberAt(set, "w14:id"))).toEqual([stylisticSet]);
	}
});

test("press.font-dialog.opens", async () => {
	const values = random("press.font-dialog.opens");
	const line = makeLine(values);
	const from = values.int(2, 5);
	const [quick, brown] = [line.word(1, from), line.word(1, from + 1)];
	const size = values.int(14, 40);
	const text = formatted(line.paragraph(1).text, { on: quick, as: { bold: true, size } });
	const tool = await openFile(variant(line, { 1: { text } }));
	await selectWord(tool, quick);
	expect(await dialogSettings(tool, "format.font")).toMatchObject({
		font: "+Body",
		style: "Bold",
		size,
	});
	await selectWord(tool, brown);
	expect(await dialogSettings(tool, "format.font")).toMatchObject({
		style: "Regular",
		size: 12,
		underline: "(none)",
		scale: 100,
		spacing: "Normal",
		position: "Normal",
	});
	await selectWord(tool, quick, 1, brown);
	const mixed = await dialogSettings(tool, "format.font");
	// Blank is "" or null, or a value left out.
	expect([mixed.style ?? "", mixed.size ?? ""]).toEqual(["", ""]);
});

test("press.font-dialog.default", async () => {
	const values = random("press.font-dialog.default");
	const line = makeLine(values);
	const quick = line.word(1, values.int(2, 6));
	const others = line.paragraph(1).words.filter((each) => each !== quick);
	const own = values.int(16, 40);
	const size = values.pick([9, 10, 11, 13, 14]);
	const text = formatted(line.paragraph(1).text, { on: quick, as: { size: own } });
	const tool = await openFile(variant(line, { 1: { text } }));
	const settings = { font: "Lato", size };
	const { body } = tool.state();
	await expect(tool.run("format.font-default", { settings })).rejects.toThrow(
		"Do you want to set the default font for:",
	);
	expect(tool.state().body).toEqual(body);
	await tool.run("format.font-default", { settings, scope: "document" });
	const paragraph = paragraphAt(tool, 1);
	expect(wordsWhere(paragraph, (run) => run.size === size && run.font === "Lato")).toEqual(
		others.map((each) => each.text),
	);
	expect(wordsWhere(paragraph, (run) => run.size === own)).toEqual([quick.text]);
	const normal = styleNamed(await saveDocx(tool), "Normal");
	expect(normal.font).toBe("Lato");
	expect(numberAt(find(normal.xml, "w:rPr/w:sz"), "w:val")).toBe(size * 2);
});
