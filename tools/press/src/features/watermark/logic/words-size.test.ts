import { expect, test } from "vitest";
import { wordsSize } from "./words-size.ts";

const ROOM = { width: 400, height: 600 };
const WORDS = { across: 4, down: 1 };

test("Words of a size of their own keep it, however little room there is", () => {
	expect(wordsSize({ size: 200, layout: "Horizontal" }, WORDS, ROOM)).toEqual({
		width: 800,
		height: 200,
	});
});

test("Automatic words fill the room", () => {
	const level = wordsSize({ size: "Auto", layout: "Horizontal" }, WORDS, ROOM);
	expect(level).toEqual({ width: 400, height: 100 });
	const turned = wordsSize({ size: "Auto", layout: "Diagonal" }, WORDS, ROOM);
	expect((turned.width + turned.height) / Math.SQRT2).toBeCloseTo(400);
});
