// @vitest-environment node
import { expect, it } from "vitest";
import { oneLine } from "./one-line.ts";

it("puts a name on one line without spaces around it", () => {
	expect(oneLine("  Big\r\nbox\t")).toBe("Big box");
	expect(oneLine(" \n ")).toBe("");
});
