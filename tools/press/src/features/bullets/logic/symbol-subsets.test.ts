import { expect, test } from "vitest";
import { symbolSubsets } from "./symbol-subsets.ts";

function subsetsOf(characters: string) {
	const held = new Set([...characters].map((each) => each.codePointAt(0)));
	return symbolSubsets((codePoint) => held.has(codePoint));
}

test("The characters that a font holds are listed by subset, symbols before letters", () => {
	expect(subsetsOf("A→←一")).toEqual([
		{ name: "Arrows", characters: ["←", "→"] },
		{ name: "Basic Latin", characters: ["A"] },
	]);
});

test("Characters that draw nothing are left out", () => {
	expect(subsetsOf("\u00AD\u2028\u202F")).toEqual([]);
});
