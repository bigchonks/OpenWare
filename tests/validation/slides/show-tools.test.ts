import { expect, test } from "vitest";
import type { SlidesShowStroke } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	allShapes,
	expectNear,
	openFixture,
	random,
	type Slides,
	savePptx,
	slideAt,
	TOLERANCE,
} from "./support.ts";
import { inkOn, showOf, type Values } from "./support-show.ts";

type Point = readonly [number, number];

/** A horizontal stroke's two ends, drawn from `values`, at a height from `top` to `bottom`. */
function line(values: Values, [top, bottom]: readonly [number, number]): [Point, Point] {
	const left = values.int(40, 300);
	const y = values.int(top, bottom);
	return [
		[left, y],
		[left + values.int(120, 500), y],
	];
}

/** deck.pptx open with the show running at slide 3, and a pen stroke drawn through each of `strokes`. */
async function drawnOnSlide3(...strokes: readonly (readonly Point[])[]): Promise<Slides> {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("show.from-current");
	await tool.run("show.pointer", { tool: "pen" });
	for (const points of strokes) await tool.run("show.draw", { points });
	return tool;
}

/** Expects a stroke to run from `from` to `to` in `colour`. */
function expectStroke(stroke: SlidesShowStroke | undefined, [from, to]: readonly Point[]): void {
	expect(stroke?.colour).toBe("#FF0000");
	const [first, last] = [stroke?.points[0], stroke?.points.at(-1)];
	expectNear(first?.[0], from?.[0] ?? 0, TOLERANCE.about, "the stroke's first x");
	expectNear(first?.[1], from?.[1] ?? 0, TOLERANCE.about, "the stroke's first y");
	expectNear(last?.[0], to?.[0] ?? 0, TOLERANCE.about, "the stroke's last x");
	expectNear(last?.[1], to?.[1] ?? 0, TOLERANCE.about, "the stroke's last y");
}

test("slides.show-tools.pen", async () => {
	const stroke = line(random("slides.show-tools.pen"), [60, 480]);
	const tool = await drawnOnSlide3(stroke);
	expect(inkOn(tool, 3)).toHaveLength(1);
	expectStroke(inkOn(tool, 3)[0], stroke);
	await tool.run("show.next");
	await tool.run("show.previous");
	expect(showOf(tool)).toMatchObject({ slide: 3, screen: "slide" });
	expect(inkOn(tool, 3)).toHaveLength(1);
	expectStroke(inkOn(tool, 3)[0], stroke);
});

test("slides.show-tools.keep", async () => {
	const stroke = line(random("slides.show-tools.keep"), [60, 480]);
	const inkObjects = (tool: Slides) =>
		slideAt(tool, 3).objects.filter((object) => object.kind === "ink");
	const kept = await drawnOnSlide3(stroke);
	await expect(kept.run("show.end")).rejects.toThrow("Do you want to keep your ink annotations?");
	await kept.run("show.end", { ink: "keep" });
	expect(kept.state().show).toBeNull();
	expect(inkObjects(kept)).toHaveLength(1);
	const pptx = await savePptx(kept);
	const slide = pptx.slides[2];
	const ink = allShapes(slide?.shapes ?? []).filter((shape) => shape.kind === "ink");
	expect(ink).toHaveLength(1);
	const part = pptx.related(slide?.path ?? "", ink[0]?.xml.attributes["r:id"] ?? "");
	expect(part && pptx.contentType(part), "the ink's part").toBe("application/inkml+xml");
	const discarded = await drawnOnSlide3(stroke);
	await discarded.run("show.end", { ink: "discard" });
	expect(discarded.state().show).toBeNull();
	expect(inkObjects(discarded)).toEqual([]);
});

test("slides.show-tools.erase", async () => {
	const values = random("slides.show-tools.erase");
	const first = line(values, [60, 250]);
	const second = line(values, [first[0][1] + 120, 500]);
	const x = (first[0][0] + first[1][0]) / 2;
	const tool = await drawnOnSlide3(first, second);
	expect(inkOn(tool, 3)).toHaveLength(2);
	await tool.run("show.pointer", { tool: "eraser" });
	await tool.run("show.draw", {
		points: [
			[x, first[0][1] - 50],
			[x, first[0][1] + 50],
		],
	});
	expect(inkOn(tool, 3)).toHaveLength(1);
	expectStroke(inkOn(tool, 3)[0], second);
	await tool.run("show.erase-all");
	expect(inkOn(tool, 3)).toEqual([]);
});

test("slides.show-tools.laser", async () => {
	const values = random("slides.show-tools.laser");
	const stroke = line(values, [60, 250]);
	const pointed = line(values, [300, 500]);
	const tool = await drawnOnSlide3(stroke);
	await tool.run("show.pointer", { tool: "laser" });
	await tool.run("show.draw", { points: pointed });
	const laser = showOf(tool).laser;
	expect(laser?.colour).toBe("#FF0000");
	expectNear(laser?.at[0], pointed[1][0], TOLERANCE.length, "the laser's x");
	expectNear(laser?.at[1], pointed[1][1], TOLERANCE.length, "the laser's y");
	expect(inkOn(tool, 3)).toHaveLength(1);
	await tool.run("show.ink-markup");
	expect(showOf(tool).inkMarkup).toBe(false);
	expect(inkOn(tool, 3)).toHaveLength(1);
	await tool.run("show.ink-markup");
	expect(showOf(tool).inkMarkup).toBe(true);
	expect(inkOn(tool, 3)).toHaveLength(1);
});
