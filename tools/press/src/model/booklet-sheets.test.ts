import { expect, test } from "vitest";
import { bookletSheets } from "./booklet-sheets.ts";

test("The outer pages share a side, and the sides turn round from one to the next", () => {
	expect(bookletSheets([0, 1, 2, 3, 4, 5, 6, 7])).toEqual([
		[7, 0],
		[1, 6],
		[5, 2],
		[3, 4],
	]);
});

test("Pages that are missing at the end leave their halves blank", () => {
	expect(bookletSheets([0, 1, 2, 3, 4])).toEqual([
		[undefined, 0],
		[1, undefined],
		[undefined, 2],
		[3, 4],
	]);
	expect(bookletSheets([5])).toEqual([[undefined, 5]]);
	expect(bookletSheets([])).toEqual([]);
});
