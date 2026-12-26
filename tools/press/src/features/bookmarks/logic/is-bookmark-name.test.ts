import { expect, test } from "vitest";
import { isBookmarkName } from "./is-bookmark-name.ts";

test("takes letters of any script, digits and underscores after a letter", () => {
	for (const name of ["a", "Speed_2", "Überblick", "章1", "x".repeat(40)]) {
		expect(isBookmarkName(name, 40), name).toBe(true);
	}
});

test("takes nothing else", () => {
	for (const name of ["", "2nd", "my mark", "_hidden", "a-b", "a\n", "x".repeat(41)]) {
		expect(isBookmarkName(name, 40), name).toBe(false);
	}
});
