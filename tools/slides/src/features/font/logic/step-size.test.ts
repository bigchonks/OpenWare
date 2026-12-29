// @vitest-environment node
import { expect, it } from "vitest";
import { stepSize } from "./step-size.ts";

const SIZES = [8, 9, 10.5, 96];

it("steps along the list, and by 10 above it and 1 below it", () => {
	const up = [1, 7.5, 8, 9.7, 95, 96, 3995, 4000].map((size) => stepSize(SIZES, size, "up"));
	expect(up).toEqual([8, 8, 9, 10.5, 96, 106, 4000, 4000]);
	const down = [4000, 106, 100, 96, 9, 8, 1.5, 1].map((size) => stepSize(SIZES, size, "down"));
	expect(down).toEqual([3990, 96, 96, 10.5, 8, 7, 1, 1]);
});
