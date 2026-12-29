// @vitest-environment node
import { expect, it } from "vitest";
import { clickedName } from "./clicked-name.ts";

it("selects a group first, then the object inside it", () => {
	const under = ["Star", "Inner", "Group 1"];
	expect(clickedName(under, new Set())).toBe("Group 1");
	expect(clickedName(under, new Set(["Group 1"]))).toBe("Inner");
	expect(clickedName(under, new Set(["Star"]))).toBe("Star");
	expect(clickedName([], new Set(["Star"]))).toBeUndefined();
});
