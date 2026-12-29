// @vitest-environment node
import { expect, it } from "vitest";
import { scribbledPoints } from "./scribbled-points.ts";

it("follows the pointer in steps once it has begun", () => {
	expect(scribbledPoints([], [5, 5], 1)).toEqual([]);
	const begun = [[0, 0]] as const;
	expect(scribbledPoints(begun, [1, 0], 1)).toBe(begun);
	expect(scribbledPoints(begun, [1, 0], 2)).toEqual([
		[0, 0],
		[1, 0],
	]);
});
