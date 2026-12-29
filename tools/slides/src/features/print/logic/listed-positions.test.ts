// @vitest-environment node
import { expect, it } from "vitest";
import { listedPositions } from "./listed-positions.ts";

it("names each slide once, in the presentation's order", () => {
	expect(listedPositions("2-3, 1", 3)).toEqual([1, 2, 3]);
	expect(listedPositions(" 4 ,2 - 4,4", 5)).toEqual([2, 3, 4]);
});

it.each(["", "0", "4", "3-2", "1,", "1;2", "one", "-1", "1-99999999999"])("refuses %o", (typed) => {
	expect(listedPositions(typed, 3)).toBeUndefined();
});
