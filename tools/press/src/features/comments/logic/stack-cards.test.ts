import { expect, test } from "vitest";
import { stackCards } from "./stack-cards.ts";

test("leaves cards with room where they want to stand and moves the others down", () => {
	const cards = [
		{ wanted: 100, height: 50 },
		{ wanted: 110, height: 50 },
		{ wanted: 400, height: 50 },
	];
	expect(stackCards(cards, 10)).toEqual([100, 160, 400]);
});

test("stacks cards by where they want to stand, whatever their order", () => {
	const cards = [
		{ wanted: 20, height: 30 },
		{ wanted: 0, height: 30 },
		{ wanted: 20, height: 30 },
	];
	expect(stackCards(cards, 5)).toEqual([35, 0, 70]);
	expect(stackCards([], 5)).toEqual([]);
});
