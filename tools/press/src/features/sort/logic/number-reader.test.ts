import { expect, test } from "vitest";
import { numberReader } from "./number-reader.ts";

test("The first number of a text is read as its language writes it", () => {
	const inEnglish = numberReader("en-GB");
	expect(inEnglish("about 1,250.5 kg of 3")).toBe(1250.5);
	expect(inEnglish("10-20 pages")).toBe(10);
	expect(inEnglish("No.5")).toBe(5);
	expect(inEnglish("costs .5")).toBe(0.5);
	expect(numberReader("de-DE")("1.250,5 kg")).toBe(1250.5);
	expect(numberReader("fr-FR")("1 250,5 kg")).toBe(1250.5);
});

test("A minus counts where it stands before the number alone", () => {
	const read = numberReader("en-GB");
	expect(read("-4 degrees")).toBe(-4);
	expect(read("\u22124 degrees")).toBe(-4);
	expect(read("A-4")).toBe(4);
});

test("Text without a number has none", () => {
	expect(numberReader("en-GB")("North")).toBeUndefined();
});
