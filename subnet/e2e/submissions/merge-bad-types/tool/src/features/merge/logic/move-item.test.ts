import { describe, expect, it } from "vitest";
import { moveItem } from "./move-item.ts";

describe("moveItem", () => {
	it("moves an item to a new position", () => {
		expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
		expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
	});

	it("ignores positions outside the list", () => {
		expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
		expect(moveItem(["a", "b"], -1, 0)).toEqual(["a", "b"]);
	});
});
