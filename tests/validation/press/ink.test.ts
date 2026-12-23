import { expect, test } from "vitest";
import {
	expectNear,
	newDocument,
	objectNames,
	type Press,
	random,
	saveDocx,
	TOLERANCE,
} from "./support.ts";
import {
	expectDisabled,
	outline,
	type Point,
	savedInk,
	span,
	strokesIn,
	twoStrokes,
} from "./support-arrange.ts";

/** Pen Colour's colours but the first pen's own, Black, and their values. */
const INK_COLOURS: Record<string, string> = {
	White: "#FFFFFF",
	Grey: "#808080",
	"Dark Red": "#C00000",
	Red: "#FF0000",
	Orange: "#FFC000",
	Yellow: "#FFFF00",
	"Light Green": "#92D050",
	Green: "#00B050",
	"Light Blue": "#00B0F0",
	Blue: "#0070C0",
	"Dark Blue": "#002060",
	Purple: "#7030A0",
};
const INKML = "application/inkml+xml";

/** A new document with `strokes` drawn with the first pen. */
async function inked(strokes: readonly Point[][]): Promise<Press> {
	const tool = await newDocument();
	await tool.run("ink.pen", { pen: 1 });
	for (const points of strokes) await tool.run("ink.drag", { points });
	return tool;
}

function expectWidth(actual: number | undefined, millimetres: number, label: string): void {
	expectNear(actual, millimetres, millimetres * TOLERANCE.share, `${label}'s width in mm`);
}

test("press.ink.pens", async () => {
	const strokes = twoStrokes(random("press.ink.pens"));
	const tool = await newDocument();
	for (const [index, pen] of [2, 4].entries()) {
		await tool.run("ink.pen", { pen });
		await tool.run("ink.drag", { points: strokes[index] });
	}
	const names = ["Ink 1", "Ink 2"];
	expect(objectNames(tool)).toEqual(names);
	const drawn = strokesIn(tool);
	expect(drawn).toHaveLength(2);
	for (const [index, stroke] of drawn.entries()) {
		const [[left, right], [from, to]] = [span(stroke), span(strokes[index] ?? [])];
		expectNear(left, from, TOLERANCE.about, `${names[index]}'s left end`);
		expectNear(right, to, TOLERANCE.about, `${names[index]}'s right end`);
	}
	const saved = savedInk(await saveDocx(tool));
	expect(saved.map((ink) => [ink.name, ink.contentType, ink.colour])).toEqual([
		["Ink 1", INKML, "#FF0000"],
		["Ink 2", INKML, "#FFFF00"],
	]);
	expectWidth(saved[0]?.width, 0.35, "Ink 1");
	expectWidth(saved[1]?.width, 6, "Ink 2");
	expect(saved[1]?.transparent, "Ink 2 is transparent").toBe(true);
});

test("press.ink.eraser", async () => {
	const values = random("press.ink.eraser");
	const [first, second] = twoStrokes(values);
	const tool = await inked([first, second]);
	/** Drags the eraser down across a horizontal stroke, away from its ends, and returns where. */
	const cross = async (kind: string, stroke: readonly Point[]) => {
		const [from, to] = span(stroke);
		const x = values.int(from + 40, to - 40);
		const y = stroke[0]?.[1] ?? 0;
		await tool.run("ink.eraser", { kind });
		await tool.run("ink.drag", {
			points: [
				[x, y - 20],
				[x, y + 20],
			],
		});
		return x;
	};
	await cross("Stroke Eraser", first);
	const split = await cross("Point Eraser", second);
	const left = strokesIn(tool);
	for (const [, y] of left.flat()) {
		expectNear(y, second[0]?.[1] ?? 0, TOLERANCE.about, "the second stroke's y");
	}
	const parts = left.map(span).sort(([one], [other]) => one - other);
	expect(parts, "the second stroke's two parts").toHaveLength(2);
	expect(parts[0]?.[1], "the left part's end").toBeLessThan(split);
	expect(parts[1]?.[0], "the right part's start").toBeGreaterThan(split);
});

test("press.ink.lasso", async () => {
	const values = random("press.ink.lasso");
	const strokes = twoStrokes(values);
	const chosen = values.int(0, 1);
	const [from, to] = span(strokes[chosen] ?? []);
	const y = strokes[chosen]?.[0]?.[1] ?? 0;
	const tool = await inked(strokes);
	await tool.run("ink.lasso-select");
	const round = { left: from - 10, top: y - 10, width: to - from + 20, height: 20 };
	await tool.run("ink.drag", { points: outline(round) });
	expect(tool.state().selection.objects).toEqual([`Ink ${chosen + 1}`]);
});

test("press.ink.pen-settings", async () => {
	const values = random("press.ink.pen-settings");
	const [points] = twoStrokes(values);
	const colour = values.pick(Object.keys(INK_COLOURS));
	const thickness = values.pick([0.25, 0.5, 0.7, 1]);
	const tool = await newDocument();
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.pen-colour", { colour });
	await tool.run("ink.pen-thickness", { thickness });
	await tool.run("ink.drag", { points });
	expect(tool.state().pens[0]).toBe(`Pen: ${colour}, ${thickness} mm`);
	const [saved] = savedInk(await saveDocx(tool));
	expect(saved?.colour).toBe(INK_COLOURS[colour]);
	expectWidth(saved?.width, thickness, "the stroke");
	await tool.run("ink.select");
	expectDisabled(tool, "ink.pen-colour", "ink.pen-thickness");
});

test("press.ink.hide-delete", async () => {
	const [points] = twoStrokes(random("press.ink.hide-delete"));
	const tool = await inked([points]);
	await tool.run("ink.hide", { on: true });
	expect(tool.state().inkHidden, "Hide Ink checked").toBe(true);
	expect(objectNames(tool)).toEqual(["Ink 1"]);
	expect(savedInk(await saveDocx(tool)).map((ink) => ink.contentType)).toEqual([INKML]);
	await tool.run("ink.hide", { on: false });
	expect(tool.state().inkHidden, "Hide Ink cleared").toBe(false);
	expect(objectNames(tool)).toEqual(["Ink 1"]);
	await tool.run("ink.delete-all");
	expect(objectNames(tool)).toEqual([]);
	expectDisabled(tool, "ink.hide", "ink.delete-all");
});
