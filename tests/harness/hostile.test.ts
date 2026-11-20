import { describe, expect, it } from "vitest";
import { cases, type SpecCommand } from "./hostile.ts";

const amplify: SpecCommand = {
	id: "effect.amplify",
	args: {
		amplification: { default: 0, min: -50, max: 50 },
		curve: { default: "linear", options: ["linear", "logarithmic"] },
		preview: "true plays the start of the selection",
	},
};

describe("the cases of a bad-input test", () => {
	it("start with no arguments and an unknown one, then give each argument its values in turn", () => {
		const given = cases(amplify);
		expect(given[0]).toEqual({});
		expect(Object.keys(given[1] ?? {})).toEqual(["not an argument"]);
		// The first round: the number far too large for each argument, the others at their defaults.
		expect(given.slice(2, 5)).toEqual([
			{ amplification: 1e9, curve: "linear" },
			{ amplification: 0, curve: 1e9 },
			{ amplification: 0, curve: "linear", preview: 1e9 },
		]);
	});

	it("are the same on every run and never more than twelve", () => {
		expect(cases(amplify)).toEqual(cases(amplify));
		expect(cases(amplify)).toHaveLength(12);
		expect(cases({ id: "edit.undo" })).toHaveLength(2);
	});

	it("give an argument with a range the values just outside it, and one with options another", () => {
		const one: SpecCommand = { id: "x", args: { level: { min: -50, max: 50, options: ["a"] } } };
		const values = cases(one).map((given) => given.level);
		expect(values).toEqual(expect.arrayContaining([-51, 51, "not one of the options"]));
	});
});
