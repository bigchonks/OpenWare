import { describe, expect, it } from "vitest";
import { areEdits, EditError, editsBetween, type Json, withEdits } from "../src/state-edits.ts";

const slide = (text: string) =>
	`<slide>${"padding ".repeat(20)}${text}${" more".repeat(20)}</slide>`;
const DECK = {
	name: "Deck",
	unsaved: false,
	parts: { "a.xml": slide("first"), "b.xml": slide("second"), "c.xml": "short" },
	sizes: [1, 2, { wide: true }],
};

/** The edits between two states, checked to make exactly the second of the first. */
function between(before: Json, after: Json) {
	const edits = editsBetween(before, after);
	const kept = JSON.stringify(before);
	expect(JSON.stringify(withEdits(before, JSON.parse(JSON.stringify(edits))))).toBe(
		JSON.stringify(after),
	);
	expect(JSON.stringify(before)).toBe(kept);
	expect(areEdits(edits)).toBe(true);
	return edits;
}

describe("edits between states", () => {
	it("are none for the same state, and small for a word changed in a long text", () => {
		expect(between(DECK, structuredClone(DECK))).toEqual([]);
		const parts = { ...DECK.parts, "b.xml": slide("another") };
		expect(between(DECK, { ...DECK, unsaved: true, parts })).toEqual([
			{ at: ["unsaved"], set: true },
			{ at: ["parts", "b.xml"], text: { from: 167, remove: 6, insert: "another" } },
		]);
	});

	it("add, remove and reorder what an object has", () => {
		const { "b.xml": second, ...others } = DECK.parts;
		between(DECK, { ...DECK, parts: others });
		const parts = { "new.xml": "new", "c.xml": "short", "a.xml": DECK.parts["a.xml"] };
		expect(between(DECK, { ...DECK, parts })).toEqual([
			{ at: ["parts", "new.xml"], set: "new" },
			{ at: ["parts"], keys: ["new.xml", "c.xml", "a.xml"] },
		]);
		expect(second).toBeDefined();
	});

	it.each<[string, Json, Json]>([
		["lists of one length", [1, [2, 3]], [1, [2, 4]]],
		["lists of another length", { a: [1, 2] }, { a: [1] }],
		["another kind of value", { a: { b: 1 } }, { a: [1] }],
		["null", { a: null }, { a: { b: null } }],
		["the whole state", "text", { a: 1 }],
		["text that repeats", "ab".repeat(50), "ab".repeat(49)],
		["emoji", `${"x".repeat(80)}😀${"y".repeat(80)}`, `${"x".repeat(80)}😁${"y".repeat(80)}`],
		["awkward keys", { constructor: 1, "": 2 }, { "": 3, constructor: { toString: 1 } }],
		["the key __proto__", JSON.parse('{"a":1}'), JSON.parse('{"a":1,"__proto__":{"b":2}}')],
	])("make %s", (_, before, after) => {
		between(before, after);
		between(after, before);
		expect(({} as Record<string, unknown>).b).toBeUndefined();
	});

	it("are refused when they do not fit", () => {
		for (const edit of [
			{ at: ["none", "deeper"], set: 1 },
			{ at: ["toString"], text: { from: 0, remove: 0, insert: "x" } },
			{ at: ["name"], text: { from: 2, remove: 9, insert: "" } },
			{ at: ["unsaved"], text: { from: 0, remove: 0, insert: "" } },
			{ at: ["sizes", 3], set: 1 },
			{ at: ["parts"], keys: ["gone.xml"] },
			{ at: ["name"], keys: [] },
		])
			expect(() => withEdits(DECK, [edit]), JSON.stringify(edit)).toThrow(EditError);
	});

	it("are told from anything else", () => {
		for (const wrong of [
			null,
			{},
			[null],
			[{ at: "a", set: 1 }],
			[{ at: [-1], set: 1 }],
			[{ at: [] }],
			[{ at: [], set: 1, keys: [] }],
			[{ at: [], keys: [1] }],
			[{ at: [], text: { from: 0.5, remove: 0, insert: "" } }],
			[{ at: [], text: null }],
		])
			expect(areEdits(wrong), JSON.stringify(wrong)).toBe(false);
		expect(areEdits([{ at: [], set: null }])).toBe(true);
	});
});
