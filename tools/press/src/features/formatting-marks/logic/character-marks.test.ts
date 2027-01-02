import { expect, test } from "vitest";
import { characterMarks } from "./character-marks.ts";

const every = () => true;
const PLACE = { size: 10, shift: 0 };

test("Marks spaces, tabs, line breaks and optional hyphens over the room they take", () => {
	const marks = characterMarks(
		[
			{ ...PLACE, text: "a b\u00A0", left: 5, advances: [6, 3, 6, 3] },
			{ ...PLACE, text: "\t", left: 23, advances: [20] },
			{ ...PLACE, text: "\u00AD", left: 43, advances: [5] },
		],
		every,
	);
	expect(marks).toEqual([
		{ ...PLACE, symbol: "·", left: 11, width: 3 },
		{ ...PLACE, symbol: "°", left: 20, width: 3 },
		{ ...PLACE, symbol: "→", left: 23, width: 20 },
		{ ...PLACE, symbol: "¬", left: 43, width: 5 },
	]);
});

test("Gives the mark of a line break, which takes no room, a place after the text", () => {
	const [mark] = characterMarks([{ ...PLACE, text: "\v", left: 40, advances: [0] }], every);
	expect(mark).toEqual({ ...PLACE, symbol: "↵", left: 40, width: 10 });
});

test("Leaves text without marks alone", () => {
	expect(characterMarks([{ ...PLACE, text: "ab", left: 0, advances: [5, 5] }], every)).toEqual([]);
});

test("Marks only the kinds of character that are shown", () => {
	const segments = [{ ...PLACE, text: "a \t", left: 0, advances: [5, 3, 20] }];
	const marks = characterMarks(segments, (kind) => kind === "tabs");
	expect(marks.map(({ symbol }) => symbol)).toEqual(["→"]);
});

test("Marks text that runs from right to left from its right edge", () => {
	const turned = { ...PLACE, left: 10, isRightToLeft: true };
	const marks = characterMarks(
		[
			{ ...turned, text: "א ", advances: [6, 3] },
			{ ...turned, text: "\t", left: 30, advances: [20] },
		],
		every,
	);
	expect(marks).toEqual([
		{ ...PLACE, symbol: "·", left: 10, width: 3 },
		{ ...PLACE, symbol: "←", left: 30, width: 20 },
	]);
});
