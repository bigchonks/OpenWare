import { describe, expect, it } from "vitest";
import { moveItem } from "./move-item.ts";

describe("moveItem", () => {
	it("moves an item up", () => {
		expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
	});

	it("moves an item to the top", () => {
		expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
	});

	it("moves an item down", () => {
		expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
	});

	it("keeps the order when the target is outside the list", () => {
		expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
		expect(moveItem(["a", "b"], 1, 2)).toEqual(["a", "b"]);
		expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
	});

	it("does not change the input", () => {
		const items = ["a", "b"];
		moveItem(items, 1, 0);
		expect(items).toEqual(["a", "b"]);
	});
});
