import { describe, expect, it } from "vitest";
import { changeCount, changeGroups } from "./changes.ts";

const changes = (added: string[], fixed: string[]) => ({
	version: "0.1.47",
	date: "2026-11-14T18:35:20+00:00",
	added,
	fixed,
});

describe("a version's changes", () => {
	it("are grouped as New, then Fixed, without empty groups", () => {
		expect(changeGroups(changes(["Zoom"], ["Undo"]))).toEqual([
			{ label: "New", items: ["Zoom"] },
			{ label: "Fixed", items: ["Undo"] },
		]);
		expect(changeGroups(changes([], ["Undo"]))).toEqual([{ label: "Fixed", items: ["Undo"] }]);
		expect(changeGroups(changes([], []))).toEqual([]);
	});

	it("are counted in words", () => {
		expect(changeCount(changes(["Zoom"], []))).toBe("1 change");
		expect(changeCount(changes(["Zoom", "Export"], ["Undo"]))).toBe("3 changes");
		expect(changeCount(changes([], []))).toBe("0 changes");
	});
});
