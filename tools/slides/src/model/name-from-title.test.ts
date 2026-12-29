// @vitest-environment node
import { expect, it } from "vitest";
import { nameFromTitle } from "./name-from-title.ts";

it("makes a title a name a file can have", () => {
	expect(nameFromTitle("Launch plan")).toBe("Launch plan");
	expect(nameFromTitle("Q1/Q2: what next?")).toBe("Q1 Q2 what next");
	expect(nameFromTitle("???")).toBe("");
	expect(nameFromTitle("a".repeat(500))).toHaveLength(100);
});
