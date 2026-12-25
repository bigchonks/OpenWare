import { expect, test } from "vitest";
import { readTarget } from "./read-target.ts";

test("Reads a number, given as one or typed", () => {
	expect([3, "3", " 007 "].map(readTarget)).toEqual([
		{ kind: "number", number: 3 },
		{ kind: "number", number: 3 },
		{ kind: "number", number: 7 },
	]);
});

test("Reads a sign as so many on or back", () => {
	expect(["+4", "-2"].map(readTarget)).toEqual([
		{ kind: "step", by: 4 },
		{ kind: "step", by: -2 },
	]);
});

test("Reads other text as a name", () => {
	const names = ["Sam Reed 2", "3a", "0"];
	expect(names.map(readTarget)).toEqual(names.map((name) => ({ kind: "name", name })));
});

test("Reads nothing in what is no number and no name", () => {
	const values = [0, 1.5, Number.NaN, 1e300, "", " ", null, {}, [], true];
	expect(values.map(readTarget)).toEqual(values.map(() => undefined));
});
