import { describe, expect, it } from "vitest";
import { stepHistory } from "./step-history.ts";

describe("stepHistory", () => {
	it("undoes and redoes a change", () => {
		const back = stepHistory({ past: ["a"], future: [] }, "b", "undo");
		expect(back).toEqual({ stacks: { past: [], future: ["b"] }, state: "a" });
		const forward = back === null ? null : stepHistory(back.stacks, "a", "redo");
		expect(forward).toEqual({ stacks: { past: ["a"], future: [] }, state: "b" });
	});

	it("returns null with nothing to undo or redo", () => {
		expect(stepHistory({ past: [], future: [] }, "a", "undo")).toBeNull();
		expect(stepHistory({ past: [], future: [] }, "a", "redo")).toBeNull();
	});
});
