import { afterEach, expect, test } from "vitest";
import { inUnits, lengthText, limitInUnits, measurementProblem } from "./length-unit.ts";
import { changeOptions, USUAL_OPTIONS } from "./options.ts";

const showIn = (unit: typeof USUAL_OPTIONS.unit) => changeOptions({ ...USUAL_OPTIONS, unit });

afterEach(() => {
	changeOptions(USUAL_OPTIONS);
});

test("Lengths show in the unit of the options, with its sign", () => {
	expect(inUnits(72)).toBe(2.54);
	expect(lengthText(72)).toBe("2.54 cm");
	showIn("Inches");
	expect(inUnits(36)).toBe(0.5);
	showIn("Millimetres");
	expect(inUnits(72)).toBe(25.4);
	showIn("Points");
	expect(inUnits(12.5)).toBe(12.5);
	showIn("Picas");
	expect(inUnits(18)).toBe(1.5);
});

test("A limit is never past the one that is kept", () => {
	expect(limitInUnits(1584)).toBe(55.87);
	expect(measurementProblem(0, 1584)).toContain("55.87");
	showIn("Inches");
	expect(limitInUnits(1584)).toBe(22);
	showIn("Points");
	expect(measurementProblem(0, 1584)).toContain("1584");
});
