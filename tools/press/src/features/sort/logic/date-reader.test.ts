import { expect, test } from "vitest";
import { dateReader } from "./date-reader.ts";

const inBritish = dateReader("en-GB");
const DAY = 2026_12_05;

test("Dates in numbers are read in the order of their language", () => {
	expect(inBritish("Due 5/12/2026")).toBe(DAY);
	expect(inBritish("5.12.26")).toBe(DAY);
	expect(inBritish("2026-12-05")).toBe(DAY);
	expect(dateReader("en-US")("12/5/2026")).toBe(DAY);
	expect(dateReader("ja-JP")("2026年12月5日")).toBe(DAY);
	expect(inBritish("12/25/1999")).toBe(1999_12_25);
});

test("Dates with the name of the month are read in their language and in English", () => {
	expect(inBritish("Saturday 5 December 2026")).toBe(DAY);
	expect(inBritish("Dec. 5th, 2026")).toBe(DAY);
	expect(inBritish("December 2026")).toBe(2026_12_01);
	expect(dateReader("es-ES")("5 de diciembre de 2026")).toBe(DAY);
	expect(dateReader("ru-RU")("5 декабря 2026 г.")).toBe(DAY);
	expect(dateReader("fr-FR")("5 déc. 2026")).toBe(DAY);
});

test("Dates without a year follow the days of one year", () => {
	expect(inBritish("3 May")).toBeLessThan(inBritish("2 June") ?? 0);
});

test("Text without a date has none", () => {
	expect(inBritish("You may go")).toBeUndefined();
	expect(inBritish("45/99/2026")).toBeUndefined();
	expect(inBritish("12 plums")).toBeUndefined();
});
