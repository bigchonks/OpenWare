import { expect, test } from "vitest";
import { layOutSheet } from "./sheet-layout.ts";

const A4 = { width: 595.3, height: 841.9 };
const LYING = { width: 841.9, height: 595.3 };

test("A page alone keeps its size", () => {
	const sheet = layOutSheet([A4], { perSheet: 1, paper: "none" });
	expect(sheet).toEqual({ ...A4, places: [{ left: 0, top: 0, scale: 1 }] });
});

test("Two upright pages stand side by side on a sheet turned on its side", () => {
	const { places, ...size } = layOutSheet([A4, A4], { perSheet: 2, paper: "none" });
	expect(size).toEqual(LYING);
	expect(places[0]?.scale).toBeCloseTo(841.9 / 2 / 595.3);
	expect(places[0]?.left).toBeCloseTo(0, 1);
	expect(places[1]?.left).toBeCloseTo(841.9 / 2, 1);
	expect(places[0]?.top).toBeCloseTo(0, 1);
});

test("Pages run across, then down, and a sheet may be left with free places", () => {
	const { places, width } = layOutSheet([A4, A4, A4], { perSheet: 4, paper: "none" });
	expect(width).toBe(A4.width);
	expect(places.map(({ left }) => left)).toEqual([0, A4.width / 2, 0]);
	expect(places.map(({ top }) => top)).toEqual([0, 0, A4.height / 2]);
});

test("A page is scaled to a paper and centred on it, which turns as the page does", () => {
	const letter = layOutSheet([A4], { perSheet: 1, paper: "Letter" });
	expect(letter).toMatchObject({ width: 612, height: 792 });
	const scale = 792 / 841.9;
	expect(letter.places[0]?.scale).toBeCloseTo(scale);
	expect(letter.places[0]?.left).toBeCloseTo((612 - 595.3 * scale) / 2);
	expect(layOutSheet([LYING], { perSheet: 1, paper: "A3" })).toMatchObject({
		...{ width: 1190.6, height: 841.9 },
	});
});
