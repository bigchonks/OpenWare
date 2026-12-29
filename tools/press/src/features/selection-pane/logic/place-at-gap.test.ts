import { expect, test } from "vitest";
import { placeAtGap } from "./place-at-gap.ts";

const top = { name: "Oval", group: null };
const first = { name: "Star", group: "Group" };
const second = { name: "Moon", group: "Group" };
const last = { name: "Box", group: null };
const rows = [top, { name: "Group", group: null }, first, second, last];

test("Counts only the rows of the same group above the gap", () => {
	expect(placeAtGap(rows, last, 0)).toBe(1);
	expect(placeAtGap(rows, last, 3)).toBe(3);
	expect(placeAtGap(rows, second, 2)).toBe(1);
});

test("A row dropped beside itself or outside its group stays or stops at the edge", () => {
	expect(placeAtGap(rows, top, 1)).toBe(1);
	expect(placeAtGap(rows, first, 5)).toBe(2);
	expect(placeAtGap(rows, second, 0)).toBe(1);
});
