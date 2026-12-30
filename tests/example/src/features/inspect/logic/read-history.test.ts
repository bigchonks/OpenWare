import { describe, expect, it } from "vitest";
import { readHistory } from "./read-history.ts";

describe("readHistory", () => {
	it("keeps the entries that are inspections", () => {
		const value = [{ name: "a", size: 1, checksum: "x" }, { name: 2 }, null, "a"];
		expect(readHistory(value)).toEqual([{ name: "a", size: 1, checksum: "x" }]);
	});

	it("gives none for anything but a list", () => {
		for (const value of [null, undefined, "a", 1, { name: "a", size: 1, checksum: "x" }]) {
			expect(readHistory(value)).toEqual([]);
		}
	});
});
