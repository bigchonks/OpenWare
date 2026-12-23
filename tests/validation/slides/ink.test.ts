import { expect, test } from "vitest";
import type { SlidesPoint } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	expectFrame,
	expectNear,
	objectNamed,
	objectNames,
	openFixture,
	random,
	savePptx,
	shapeNamed,
	slideAt,
	TOLERANCE,
} from "./support.ts";
import { savedInk, savedSlide, strokesOf } from "./support-media.ts";

/** Millimetres in points. */
const POINTS_PER_MM = 72 / 25.4;

/** Pen Colour's colours and their values. */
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

/** Two horizontal strokes made for the run, far enough apart for a path round one to leave the other out. */
function twoStrokes(values: ReturnType<typeof random>): [SlidesPoint[], SlidesPoint[]] {
	const row = (top: number, bottom: number): SlidesPoint[] => {
		const [y, from] = [values.int(top, bottom), values.int(60, 400)];
		return [
			[from, y],
			[from + values.int(150, 480), y],
		];
	};
	return [row(60, 240), row(320, 480)];
}

/** The leftmost and rightmost x of a stroke's points. */
function span(points: readonly SlidesPoint[]): [number, number] {
	const xs = points.map(([x]) => x);
	return [Math.min(...xs), Math.max(...xs)];
}

test("slides.ink.pens", async () => {
	const values = random("slides.ink.pens");
	const strokes = twoStrokes(values);
	const tool = await openFixture("blank.pptx");
	await tool.run("ink.pen", { pen: 2 });
	await tool.run("ink.drag", { points: strokes[0] });
	await tool.run("ink.pen", { pen: 4 });
	await tool.run("ink.drag", { points: strokes[1] });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Ink 1", "Ink 2"]);
	for (const [index, name] of ["Ink 1", "Ink 2"].entries()) {
		const drawn = strokesOf([objectNamed(tool, name, 1)]);
		const [left, right] = span(drawn.flat());
		const [from, to] = span(strokes[index] ?? []);
		expectNear(left, from, TOLERANCE.about, `${name}'s left end`);
		expectNear(right, to, TOLERANCE.about, `${name}'s right end`);
	}
	const [pen, highlighter] = savedInk(await savePptx(tool), 1);
	expect([pen?.name, highlighter?.name]).toEqual(["Ink 1", "Ink 2"]);
	expect([pen?.contentType, highlighter?.contentType]).toEqual([
		"application/inkml+xml",
		"application/inkml+xml",
	]);
	expect(pen?.colour).toBe("#FF0000");
	expectNear(pen?.width, 0.35, 0.35 * TOLERANCE.share, "Ink 1's width in mm");
	expect(highlighter?.colour).toBe("#FFFF00");
	expectNear(highlighter?.width, 6, 6 * TOLERANCE.share, "Ink 2's width in mm");
	expect(highlighter?.transparent, "Ink 2 is transparent").toBe(true);
});

test("slides.ink.eraser", async () => {
	const values = random("slides.ink.eraser");
	const [first, second] = twoStrokes(values);
	const across = (stroke: SlidesPoint[]) => {
		const [from, to] = span(stroke);
		return values.int(from + 40, to - 40);
	};
	const [erased, split] = [across(first), across(second)];
	const [y1, y2] = [first[0]?.[1] ?? 0, second[0]?.[1] ?? 0];
	const tool = await openFixture("blank.pptx");
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.drag", { points: first });
	await tool.run("ink.drag", { points: second });
	await tool.run("ink.eraser", { kind: "Stroke Eraser" });
	await tool.run("ink.drag", {
		points: [
			[erased, y1 - 20],
			[erased, y1 + 20],
		],
	});
	await tool.run("ink.eraser", { kind: "Point Eraser" });
	await tool.run("ink.drag", {
		points: [
			[split, y2 - 20],
			[split, y2 + 20],
		],
	});
	const left = strokesOf(slideAt(tool, 1).objects);
	const rows = left.flat().map(([, y]) => y);
	expect(
		rows.every((y) => Math.abs(y - y2) <= TOLERANCE.about),
		"only the second stroke's ink is left",
	).toBe(true);
	const spans = left.map(span).sort(([a], [b]) => a - b);
	expect(spans, "the second stroke's two parts").toHaveLength(2);
	expect(spans[0]?.[1], "the left part ends left of the eraser").toBeLessThan(split);
	expect(spans[1]?.[0], "the right part starts right of the eraser").toBeGreaterThan(split);
});

test("slides.ink.lasso", async () => {
	const values = random("slides.ink.lasso");
	const [first, second] = twoStrokes(values);
	const [from, to] = span(first);
	const y = first[0]?.[1] ?? 0;
	const tool = await openFixture("blank.pptx");
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.drag", { points: first });
	await tool.run("ink.drag", { points: second });
	await tool.run("ink.lasso-select");
	await tool.run("ink.drag", {
		points: [
			[from - 10, y - 10],
			[to + 10, y - 10],
			[to + 10, y + 10],
			[from - 10, y + 10],
			[from - 10, y - 10],
		],
	});
	expect(tool.state().selection.objects).toEqual(["Ink 1"]);
});

test("slides.ink.pen-settings", async () => {
	const values = random("slides.ink.pen-settings");
	const [stroke] = twoStrokes(values);
	const colour = values.pick(Object.keys(INK_COLOURS));
	const thickness = values.pick([0.25, 0.5, 0.7, 1]);
	const tool = await openFixture("blank.pptx");
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.pen-colour", { colour });
	await tool.run("ink.pen-thickness", { thickness });
	await tool.run("ink.drag", { points: stroke });
	expect(tool.state().pens[0]).toBe(`Pen: ${colour}, ${thickness} mm`);
	const [saved] = savedInk(await savePptx(tool), 1);
	expect(saved?.colour).toBe(INK_COLOURS[colour]);
	expectNear(saved?.width, thickness, thickness * TOLERANCE.share, "the stroke's width in mm");
});

test("slides.ink.to-shape", async () => {
	const values = random("slides.ink.to-shape");
	const [left, top] = [values.int(60, 400), values.int(60, 250)];
	const [width, height] = [values.int(120, 400), values.int(80, 220)];
	const tool = await openFixture("blank.pptx");
	await tool.run("ink.to-shape", { on: true });
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.drag", {
		points: [
			[left, top],
			[left + width, top],
			[left + width, top + height],
			[left, top + height],
			[left, top],
		],
	});
	expect(objectNames(slideAt(tool, 1))).toEqual(["Rectangle 1"]);
	const shape = objectNamed(tool, "Rectangle 1", 1);
	expect(shape.kind).toBe("shape");
	expectFrame(shape, { left, top, width, height }, TOLERANCE.about);
	expect(shape.line.colour?.hex).toBe("#000000");
	expectNear(shape.line.width, 0.35 * POINTS_PER_MM, TOLERANCE.about, "the outline's width");
	expect(shape.fill.kind).toBe("none");
	const saved = shapeNamed(savedSlide(await savePptx(tool)), "Rectangle 1");
	expect(saved.geometry).toBe("rect");
});

test("slides.ink.hide", async () => {
	const [stroke] = twoStrokes(random("slides.ink.hide"));
	const tool = await openFixture("blank.pptx");
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.drag", { points: stroke });
	await tool.run("ink.hide", { on: true });
	expect(tool.state().inkHidden, "Hide Ink checked").toBe(true);
	expect(objectNames(slideAt(tool, 1))).toEqual(["Ink 1"]);
	const saved = savedInk(await savePptx(tool), 1);
	expect(saved.map((ink) => [ink.name, ink.contentType])).toEqual([
		["Ink 1", "application/inkml+xml"],
	]);
	await tool.run("ink.hide", { on: false });
	expect(tool.state().inkHidden, "Hide Ink cleared").toBe(false);
	expect(objectNames(slideAt(tool, 1))).toEqual(["Ink 1"]);
});
