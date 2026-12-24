import { expect, test } from "vitest";
import { carryPlaces, type TextParagraph } from "./carry-places.ts";

const paragraphs = (...texts: string[]): TextParagraph[] =>
	texts.map((text) => ({ element: {}, text }));

test("A place moves with its paragraph as others come and go before it", () => {
	const [first, second] = paragraphs("One", "teh cat");
	if (first === undefined || second === undefined) throw new Error("There are two");
	const place = { at: 1, start: 0, end: 3 };
	expect(carryPlaces([place], [first, second], [second])).toEqual([{ ...place, at: 0 }]);
	const added = [...paragraphs("New"), first, second];
	expect(carryPlaces([place], [first, second], added)).toEqual([{ ...place, at: 2 }]);
});

test("A place moves with the text around it, and is lost once its own text changes", () => {
	const place = { at: 0, start: 4, end: 7 };
	const before = paragraphs("See teh cat");
	expect(carryPlaces([place], before, paragraphs("Now see teh cat"))).toEqual([
		{ at: 0, start: 8, end: 11 },
	]);
	expect(carryPlaces([place], before, paragraphs("See teh dog"))).toEqual([place]);
	expect(carryPlaces([place], before, paragraphs("See the cat"))).toEqual([]);
});

test("A place follows its text into the paragraph that Enter starts", () => {
	const place = { at: 0, start: 4, end: 7 };
	expect(carryPlaces([place], paragraphs("See teh cat"), paragraphs("See ", "teh cat"))).toEqual([
		{ at: 1, start: 0, end: 3 },
	]);
});

test("Changes in several paragraphs leave the places between them", () => {
	const place = { at: 1, start: 0, end: 3 };
	const before = paragraphs("One", "teh cat", "Two");
	expect(carryPlaces([place], before, paragraphs("Won", "teh cats", "Too"))).toEqual([place]);
});
