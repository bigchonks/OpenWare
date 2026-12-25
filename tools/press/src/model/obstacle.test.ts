import { expect, test } from "vitest";
import { isInTheWay, type Obstacle, roomAround } from "./obstacle.ts";

const COLUMN = { left: 72, width: 400 };

/** An object 100 pt wide and 60 pt high, 150 pt from the column's left edge. */
const SQUARE: Obstacle = {
	wrapping: "square",
	sides: "both",
	distances: { top: 0, bottom: 0, left: 10, right: 10 },
	outline: undefined,
	...{ left: 222, right: 322, top: 100, bottom: 160 },
};

const ask = (top: number, least = 20) => ({ top, height: 12, least });
const room = (obstacle: Partial<Obstacle>, top = 110, least = 20) =>
	roomAround([{ ...SQUARE, ...obstacle }], COLUMN, ask(top, least));

test("A line beside an object has the parts on its two sides, away from it", () => {
	expect(room({})).toEqual({
		skip: 0,
		slots: [
			[0, 140],
			[260, 400],
		],
	});
	expect(room({}, 80).slots).toEqual([[0, 400]]);
	expect(room({}, 160).slots).toEqual([[0, 400]]);
});

test("Text goes on the sides asked for alone", () => {
	expect(room({ sides: "left" }).slots).toEqual([[0, 140]]);
	expect(room({ sides: "right" }).slots).toEqual([[260, 400]]);
	expect(room({ sides: "largest", left: 252, right: 352 }).slots).toEqual([[0, 170]]);
});

test("A side with less than 72 pt takes no text", () => {
	expect(room({ left: 150 }).slots).toEqual([[260, 400]]);
	expect(room({ left: 150, right: 420 })).toEqual({ skip: 50, slots: [[0, 400]] });
});

test("A word too wide for one side goes to the next, or below", () => {
	expect(room({ left: 172 }, 110, 100).slots).toEqual([[260, 400]]);
	expect(room({}, 110, 200)).toEqual({ skip: 50, slots: [[0, 400]] });
});

test("Text goes above and below an object, with its distances", () => {
	const distances = { top: 5, bottom: 8, left: 0, right: 0 };
	expect(room({ wrapping: "top-and-bottom", distances }, 90)).toEqual({
		skip: 78,
		slots: [[0, 400]],
	});
	expect(room({ wrapping: "top-and-bottom", distances }, 82).skip).toBe(0);
});

test("Tight text follows the outline, and through text goes into its open parts", () => {
	const outline = [
		{ x: 172, y: 100 },
		{ x: 192, y: 100 },
		{ x: 192, y: 140 },
		{ x: 352, y: 140 },
		{ x: 352, y: 100 },
		{ x: 372, y: 100 },
		{ x: 372, y: 160 },
		{ x: 172, y: 160 },
	];
	const open = { outline, left: 172, right: 372 };
	expect(room({ ...open, wrapping: "tight" }).slots).toEqual([
		[0, 90],
		[310, 400],
	]);
	expect(room({ ...open, wrapping: "through" }).slots).toEqual([
		[0, 90],
		[130, 270],
		[310, 400],
	]);
});

test("An object beside the column is not in its way", () => {
	const beside = { ...SQUARE, left: 500, right: 560 };
	expect(isInTheWay([beside], COLUMN, { top: 110, height: 12 })).toBe(false);
	expect(isInTheWay([SQUARE], COLUMN, { top: 110, height: 12 })).toBe(true);
});
