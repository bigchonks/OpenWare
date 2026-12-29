import { expect, test } from "vitest";
import { rowsAbove } from "./rows-above.ts";

test("Rows above a page are as high as their highest pages", () => {
	expect(rowsAbove([10, 20, 30, 5, 7], 2, 4)).toEqual({ count: 2, height: 50 });
	expect(rowsAbove([10, 20, 30], 1, 2)).toEqual({ count: 2, height: 30 });
	expect(rowsAbove([10, 20], 2, 1)).toEqual({ count: 0, height: 0 });
});
