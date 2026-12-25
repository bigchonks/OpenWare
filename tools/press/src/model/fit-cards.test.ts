import { expect, test } from "vitest";
import { fitCards } from "./fit-cards.ts";

test("Cards with room stand where they want to", () => {
	const cards = [
		{ wanted: 10, height: 20 },
		{ wanted: 60, height: 20 },
	];
	expect(fitCards(cards, { gap: 5, room: 100 })).toEqual({ tops: [10, 60], scale: 1 });
});

test("Cards that would go past the end move up, and those above make room", () => {
	const cards = [
		{ wanted: 40, height: 30 },
		{ wanted: 70, height: 40 },
	];
	expect(fitCards(cards, { gap: 5, room: 100 })).toEqual({ tops: [25, 60], scale: 1 });
});

test("More cards than there is room for are drawn smaller", () => {
	const cards = [
		{ wanted: 50, height: 95 },
		{ wanted: 50, height: 100 },
	];
	expect(fitCards(cards, { gap: 5, room: 100 })).toEqual({ tops: [0, 100], scale: 0.5 });
});
