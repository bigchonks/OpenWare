// @vitest-environment node
import { describe, expect, it } from "vitest";
import { changedPart } from "./changed-part.ts";

describe("changedPart", () => {
	it("finds what was typed, deleted or replaced", () => {
		expect(changedPart("one two", "one big two")).toEqual({ start: 4, end: 4, typed: "big " });
		expect(changedPart("one two", "one")).toEqual({ start: 3, end: 7, typed: "" });
		expect(changedPart("one two", "one 2")).toEqual({ start: 4, end: 7, typed: "2" });
		expect(changedPart("same", "same")).toEqual({ start: 4, end: 4, typed: "" });
	});

	it("puts a repeated character where the cursor is", () => {
		expect(changedPart("aab", "aaab", 1)).toEqual({ start: 1, end: 1, typed: "a" });
	});

	it("never cuts a character in half", () => {
		expect(changedPart("😀", "😁")).toEqual({ start: 0, end: 2, typed: "😁" });
		expect(changedPart("x😀", "x\u{1F400}\u{DE00}".slice(0, 3))).toMatchObject({ start: 1 });
	});
});
