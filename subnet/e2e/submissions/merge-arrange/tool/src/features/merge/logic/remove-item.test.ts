import { describe, expect, it } from "vitest";
import { removeItem } from "./remove-item.ts";

describe("removeItem", () => {
	it("removes the item at the index", () => {
		expect(removeItem(["a", "b", "c"], 1)).toEqual(["a", "c"]);
	});

	it("keeps the list when the index is outside it", () => {
		expect(removeItem(["a", "b"], 4)).toEqual(["a", "b"]);
	});
});
