import { expect, test } from "vitest";
import { vmlColour, vmlDegrees, vmlLength, vmlShare } from "./vml.ts";

test("Lengths are read in every unit, and nothing else is a length", () => {
	expect(vmlLength("412.4pt")).toBe(412.4);
	expect(vmlLength("2in")).toBe(144);
	expect(vmlLength("10")).toBe(10);
	expect(vmlLength("wide")).toBeUndefined();
	expect(vmlLength("3em")).toBeUndefined();
	expect(vmlLength(undefined)).toBeUndefined();
});

test("Angles are read in degrees and in fixed-point ones", () => {
	expect(vmlDegrees("315")).toBe(315);
	expect(vmlDegrees("-2949120fd")).toBe(315);
	expect(vmlDegrees("round")).toBe(0);
});

test("Shares are read as numbers, percentages and fixed-point numbers", () => {
	expect(vmlShare(".5", 1)).toBe(0.5);
	expect(vmlShare("50%", 1)).toBe(0.5);
	expect(vmlShare("32768f", 1)).toBe(0.5);
	expect(vmlShare("half", 1)).toBe(1);
});

test("Colours are read by name and in short, without their place in the theme", () => {
	expect(vmlColour("silver", "#000000")).toBe("#C0C0C0");
	expect(vmlColour("#abc", "#000000")).toBe("#AABBCC");
	expect(vmlColour("#4472c4 [3204]", "#000000")).toBe("#4472C4");
	expect(vmlColour("__proto__", "#000000")).toBe("#000000");
});
