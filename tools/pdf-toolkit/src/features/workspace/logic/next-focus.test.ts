import { describe, expect, it } from "vitest";
import { nextFocus } from "./next-focus.ts";

describe("nextFocus", () => {
	const keys = ["a", "b", "c"];

	it("moves one page with the arrow keys and stops at the ends", () => {
		expect(nextFocus(keys, "b", "ArrowRight")).toBe("c");
		expect(nextFocus(keys, "b", "ArrowUp")).toBe("a");
		expect(nextFocus(keys, "c", "ArrowDown")).toBe("c");
	});

	it("jumps to the first and last page, and ignores other keys", () => {
		expect(nextFocus(keys, "b", "Home")).toBe("a");
		expect(nextFocus(keys, "a", "End")).toBe("c");
		expect(nextFocus(keys, "a", "Enter")).toBeUndefined();
	});
});
