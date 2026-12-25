import { expect, test } from "vitest";
import { readPageList } from "./page-list.ts";

/** Seven pages: three of a first section, then four of a second. */
const SECTIONS = [1, 1, 1, 2, 2, 2, 2];

test("Numbers and ranges count the pages from the document's start", () => {
	expect(readPageList("1, 3, 5-7", SECTIONS)).toEqual([0, 2, 4, 5, 6]);
	expect(readPageList(" 2 - 3 ;7", SECTIONS)).toEqual([1, 2, 6]);
});

test("Pages come in the order they are named, each once", () => {
	expect(readPageList("5, 1-2, 2", SECTIONS)).toEqual([4, 0, 1]);
});

test("A page is named by its place in a section too", () => {
	expect(readPageList("p1s2", SECTIONS)).toEqual([3]);
	expect(readPageList("P3s1-p2S2", SECTIONS)).toEqual([2, 3, 4]);
});

test.each(["", ",", "0", "8", "3-2", "1-", "1--2", "one", "p4s1", "p1s3", "1.5", "1-999999999"])(
	"%j names no pages",
	(text) => {
		expect(readPageList(text, SECTIONS)).toBeUndefined();
	},
);
