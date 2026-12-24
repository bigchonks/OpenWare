import { expect, test } from "vitest";
import { datePicture, timePicture, writeDate } from "./date-pictures.ts";

const AFTERNOON = new Date(2026, 8, 3, 14, 5, 9);
const MIDNIGHT = new Date(2026, 0, 31, 0, 0, 0);

test("Each language has its short date and time", () => {
	const pictures = ["en-GB", "en-US", "de-DE", "fr-FR", "nl-NL"].map(datePicture);
	expect(pictures).toEqual(["dd/MM/yyyy", "M/d/yyyy", "dd.MM.yyyy", "dd/MM/yyyy", "d-M-yyyy"]);
	expect(["en-GB", "en-US", "de-DE"].map(timePicture)).toEqual(["HH:mm", "h:mm am/pm", "HH:mm"]);
});

test("A language that nobody knows is written as British English", () => {
	expect(datePicture("not a language")).toBe("dd/MM/yyyy");
	expect(writeDate("dddd", AFTERNOON, "")).toBe("Thursday");
});

test("A picture writes numbers, names and words in quotes", () => {
	const write = (picture: string) => writeDate(picture, AFTERNOON, "en-GB");
	expect(write("dd/MM/yy HH:mm:ss")).toBe("03/09/26 14:05:09");
	expect(write("dddd, d MMMM yyyy")).toBe("Thursday, 3 September 2026");
	expect(write("h:mm am/pm")).toBe("2:05 PM");
	expect(write("d 'day' M")).toBe("3 day 9");
	expect(writeDate("d MMMM", AFTERNOON, "fr-FR")).toBe("3 septembre");
	expect(writeDate("h:mm AM/PM", MIDNIGHT, "en-US")).toBe("12:00 AM");
});
