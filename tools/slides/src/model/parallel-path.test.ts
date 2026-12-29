// @vitest-environment node
import { expect, it } from "vitest";
import { type PathPoint, Pen, pathData } from "./outline-path.ts";
import { parallelPath } from "./parallel-path.ts";

const SQUARE: readonly PathPoint[] = [
	[0, 0],
	[100, 0],
	[100, 100],
	[0, 100],
];

it("moves a closed path inward, whichever way it runs", () => {
	const clockwise = parallelPath(new Pen().polygon(SQUARE).path(), 10);
	expect(pathData(clockwise)).toBe("M10 10L90 10L90 90L10 90Z");
	const anticlockwise = parallelPath(new Pen().polygon([...SQUARE].reverse()).path(), 10);
	expect(pathData(anticlockwise)).toBe("M10 90L90 90L90 10L10 10Z");
});

it("moves an open path to its right, around its corners", () => {
	const path = new Pen().move(0, 0).line([50, 0], [50, 50]).path();
	expect(pathData(parallelPath(path, 5))).toBe("M0 5L45 5L45 50");
	expect(parallelPath(path, 0)).toBe(path);
	expect(parallelPath([], 5)).toEqual([]);
});

it("keeps a circle a circle", () => {
	const moved = parallelPath(new Pen().ellipse([0, 0], 50, 50).path(), -10);
	const points = moved.flatMap((step) => step.points);
	for (const [x, y] of points) expect(Math.hypot(x, y)).toBeCloseTo(60, 1);
});
