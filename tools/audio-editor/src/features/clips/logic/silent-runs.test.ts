import { expect, test } from "vitest";
import { silentRuns } from "./silent-runs.ts";

test("finds runs of silence in every channel at least the shortest length", () => {
	const left = new Float32Array([1, 0, 1, 0, 0, 0, 1, 0, 0]);
	const right = new Float32Array([0, 0, 0, 0, 0, 0, 1, 0, 0]);
	expect(silentRuns([left, right], 0, 9, 2)).toEqual([
		[3, 6],
		[7, 9],
	]);
	expect(silentRuns([left], 0, 5, 3)).toEqual([]);
});
