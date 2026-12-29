import { expect, test } from "vitest";
import { movedTo } from "./moved-to.ts";

test("Moves an item up, down and to where it is", () => {
	expect(movedTo(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
	expect(movedTo(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
	expect(movedTo(["a", "b", "c"], "b", 1)).toEqual(["a", "b", "c"]);
});
