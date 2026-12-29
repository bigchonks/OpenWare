// @vitest-environment node
import { expect, it } from "vitest";
import { rulerMarks } from "./ruler-marks.ts";

const numbersAt = (scale: number) =>
	rulerMarks({ length: 100, scale, unit: 10, divisions: 4 }).flatMap(({ at, number }) =>
		number === undefined ? [] : [[at, number]],
	);

it("counts from the middle of the slide to both ends", () => {
	expect(numbersAt(3).slice(3, 8)).toEqual([
		[30, 2],
		[40, 1],
		[50, 0],
		[60, 1],
		[70, 2],
	]);
});

it("leaves numbers and marks out where there is no room for them", () => {
	expect(numbersAt(1.2)).toEqual([
		[10, 4],
		[30, 2],
		[50, 0],
		[70, 2],
		[90, 4],
	]);
	expect(rulerMarks({ length: 100, scale: 3, unit: 10, divisions: 4 })).toHaveLength(41);
	expect(rulerMarks({ length: 100, scale: 0, unit: 10, divisions: 4 })).toEqual([]);
});
