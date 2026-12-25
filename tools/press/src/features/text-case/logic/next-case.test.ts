import { expect, it } from "vitest";
import { nextCase } from "./next-case.ts";

it.each([
	["quick brown", "capitalise"],
	["Quick Brown", "upper"],
	["QUICK BROWN", "lower"],
	["qUick", "lower"],
	["the fox. it ran.", "sentence"],
	["The fox. It ran.", "upper"],
	["The Fox.", "lower"],
	["a", "capitalise"],
	["A", "lower"],
])("goes on from %s to %s", (text, next) => {
	expect(nextCase(text)).toBe(next);
});
