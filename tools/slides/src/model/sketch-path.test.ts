// @vitest-environment node
import { expect, it } from "vitest";
import { Pen } from "./outline-path.ts";
import { sketchPath } from "./sketch-path.ts";

const path = new Pen()
	.polygon([
		[0, 0],
		[120, 0],
		[120, 60],
	])
	.path();

it("strays a little from the path, the same way each time, and closes it", () => {
	const drawn = sketchPath(path, "lineSketchFreehand");
	expect(sketchPath(path, "lineSketchFreehand")).toEqual(drawn);
	expect(drawn).not.toEqual(path);
	const points = drawn.flatMap((step) => step.points);
	for (const [x, y] of points) {
		expect(x).toBeGreaterThan(-3);
		expect(x).toBeLessThan(123);
		expect(y).toBeGreaterThan(-3);
		expect(y).toBeLessThan(63);
	}
	const [start, end] = [points[0], points.at(-1)];
	expect(end?.[0]).toBeCloseTo(start?.[0] ?? Number.NaN, 3);
	expect(end?.[1]).toBeCloseTo(start?.[1] ?? Number.NaN, 3);
});

it("draws a scribbled path twice, and a plain one as it is", () => {
	const drawn = sketchPath(path, "lineSketchScribble");
	expect(drawn.filter((step) => step.command === "M")).toHaveLength(2);
	expect(sketchPath(path, "lineSketchNone")).toBe(path);
});
