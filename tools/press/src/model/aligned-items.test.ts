import { expect, test } from "vitest";
import { alignItems } from "./aligned-items.ts";

const align = (one: string, other: string) =>
	alignItems([...one], [...other], (mine, theirs) => mine === theirs);

test("Finds what two lists have in common around several changes", () => {
	const { same, gaps } = align("abcdef", "aXcdYZf");
	expect([...same]).toEqual([
		[0, 0],
		[2, 2],
		[3, 3],
		[5, 6],
	]);
	expect(gaps).toEqual([
		{ from: 1, to: 2, otherFrom: 1, otherTo: 2 },
		{ from: 4, to: 5, otherFrom: 4, otherTo: 6 },
	]);
});

test("Lists that only grew or only shrank have a gap on one side", () => {
	expect(align("ab", "Xab").gaps).toEqual([{ from: 0, to: 0, otherFrom: 0, otherTo: 1 }]);
	expect(align("abc", "ac").gaps).toEqual([{ from: 1, to: 2, otherFrom: 1, otherTo: 1 }]);
	expect(align("", "").gaps).toEqual([]);
});

test("Lists with nothing in common are one gap", () => {
	const { same, gaps } = align("abc", "XY");
	expect(same.size).toBe(0);
	expect(gaps).toEqual([{ from: 0, to: 3, otherFrom: 0, otherTo: 2 }]);
});
