// @vitest-environment node
import { describe, expect, it } from "vitest";
import { movedInOrder, type OrderMove } from "./moved-in-order.ts";

/** The letters of `items` after a move of those in `moved`. */
function order(items: string, moved: string, move: OrderMove): string {
	return movedInOrder([...items], (item) => moved.includes(item), move).join("");
}

describe("movedInOrder", () => {
	it("moves items past all the others, in their own order", () => {
		expect(order("abcd", "ac", "front")).toBe("bdac");
		expect(order("abcd", "bd", "back")).toBe("bdac");
	});

	it("moves each item one place, and those beside each other together", () => {
		expect(order("abcd", "ac", "forward")).toBe("badc");
		expect(order("abcd", "ab", "forward")).toBe("cabd");
		expect(order("abcd", "bd", "backward")).toBe("badc");
		expect(order("abcd", "cd", "backward")).toBe("acdb");
	});

	it("leaves items that are at the end already", () => {
		expect(order("abcd", "cd", "forward")).toBe("abcd");
		expect(order("abcd", "ab", "backward")).toBe("abcd");
	});
});
