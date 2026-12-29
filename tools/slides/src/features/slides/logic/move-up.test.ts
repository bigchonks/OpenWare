// @vitest-environment node
import { expect, it } from "vitest";
import { moveUp } from "./move-up.ts";

it("moves each selected item up one place, and leaves those at the top", () => {
	expect(moveUp(["a", "b", "c", "d"], new Set(["b", "c"]))).toEqual(["b", "c", "a", "d"]);
	expect(moveUp(["a", "b", "c", "d"], new Set(["a", "b", "d"]))).toEqual(["a", "b", "d", "c"]);
});
