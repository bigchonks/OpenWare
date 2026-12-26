import { expect, test } from "vitest";
import { type SortKey, type SortType, sortedOrder } from "./sorted-order.ts";

const BRITISH = { language: "en-GB", isCaseSensitive: false };

const key = (type: SortType, texts: readonly string[], isDescending = false): SortKey => ({
	type,
	texts,
	isDescending,
});

function sorted(type: SortType, texts: readonly string[], alphabet = BRITISH) {
	return sortedOrder(texts.length, [key(type, texts)], alphabet).map((index) => texts[index]);
}

test("Text follows the alphabet of the language", () => {
	expect(sorted("Text", ["zebra", "ärlig"])).toEqual(["ärlig", "zebra"]);
	const swedish = { language: "sv-SE", isCaseSensitive: false };
	expect(sorted("Text", ["ärlig", "zebra"], swedish)).toEqual(["zebra", "ärlig"]);
});

test("Capitals count only where they are to", () => {
	expect(sorted("Text", ["Plan", "plan"])).toEqual(["Plan", "plan"]);
	const sensitive = { language: "en-GB", isCaseSensitive: true };
	expect(sorted("Text", ["Plan", "plan", "note"], sensitive)).toEqual(["note", "plan", "Plan"]);
});

test("Text without a number comes before the numbers", () => {
	expect(sorted("Number", ["10 apples", "none", "9 pears"])).toEqual([
		"none",
		"9 pears",
		"10 apples",
	]);
});

test("A later key decides between equal ones, which else keep their order", () => {
	const names = key("Text", ["b", "a", "b", "b"]);
	expect(sortedOrder(4, [names], BRITISH)).toEqual([1, 0, 2, 3]);
	expect(sortedOrder(4, [{ ...names, isDescending: true }], BRITISH)).toEqual([0, 2, 3, 1]);
	const ages = key("Number", ["1", "2", "2", "3"], true);
	expect(sortedOrder(4, [names, ages], BRITISH)).toEqual([1, 3, 2, 0]);
});
