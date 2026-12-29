// @vitest-environment node
import { expect, it } from "vitest";
import { isFileName } from "./file-name.ts";

it("takes only names every system can store", () => {
	expect(isFileName("Launch plan 2.0", 20)).toBe(true);
	expect(isFileName("Año 計画", 20)).toBe(true);
	for (const name of ["", "  ", "Q1/Q2", "Plan: draft", "Why?", "two\nlines", "a".repeat(21)]) {
		expect(isFileName(name, 20), name).toBe(false);
	}
});
