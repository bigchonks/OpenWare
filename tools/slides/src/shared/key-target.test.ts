// @vitest-environment node
import { expect, it } from "vitest";
import { keyTarget } from "./key-target.ts";

it("moves by a place, or to an end, and stays within the list", () => {
	expect(keyTarget("ArrowUp", 1, 3)).toBe(0);
	expect(keyTarget("ArrowUp", 0, 3)).toBe(0);
	expect(keyTarget("ArrowDown", 1, 3)).toBe(2);
	expect(keyTarget("ArrowDown", 2, 3)).toBe(2);
	expect(keyTarget("Home", 2, 3)).toBe(0);
	expect(keyTarget("End", 0, 3)).toBe(2);
	expect(keyTarget("a", 0, 3)).toBeUndefined();
});
