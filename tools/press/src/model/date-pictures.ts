import { USUAL_LANGUAGE } from "./text-look.ts";

/** The languages whose short date is not the one with two digits for the day and the month. */
const SHORT_DATES: Readonly<Record<string, string>> = {
	"en-us": "M/d/yyyy",
	nl: "d-M-yyyy",
	"nl-nl": "d-M-yyyy",
};

/** What each part of a date is in a picture. */
const PICTURED: Readonly<Record<string, string>> = { day: "dd", month: "MM", year: "yyyy" };

/** The parts of a picture that stand for something: words in quotes, and the letters of the date and the time. */
const PARTS = /'[^']*'|[Aa][Mm]\/[Pp][Mm]|[dD]{1,4}|M{1,4}|[yY]{1,4}|H{1,2}|h{1,2}|m{1,2}|s{1,2}/g;

/** A way to write dates in a language, with the calendar and the digits that pictures count in. */
function formatIn(language: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const plain = { calendar: "gregory", numberingSystem: "latn", ...options };
	try {
		return new Intl.DateTimeFormat(language, plain);
	} catch {
		return new Intl.DateTimeFormat(USUAL_LANGUAGE, plain);
	}
}

/** The picture of the short date of a language, such as dd/MM/yyyy. */
export function datePicture(language: string): string {
	const known = SHORT_DATES[language.toLowerCase()];
	if (known !== undefined) return known;
	const numbers = { day: "2-digit", month: "2-digit", year: "numeric" } as const;
	return formatIn(language, numbers)
		.formatToParts(new Date(0))
		.map(({ type, value }) => PICTURED[type] ?? value)
		.join("");
}

/** The picture of the short time of a language, such as HH:mm. */
export function timePicture(language: string): string {
	const { hour12 } = formatIn(language, { hour: "numeric" }).resolvedOptions();
	return hour12 ? "h:mm am/pm" : "HH:mm";
}

function digits(value: number, part: string): string {
	return String(value).padStart(Math.min(2, part.length), "0");
}

/** A time to write, and the way its day or month is named in a language. */
interface Written {
	readonly now: Date;
	name(options: Intl.DateTimeFormatOptions): string;
}

/** The name of a day or a month, or its number for a part with one or two letters. */
function nameOrNumber(
	part: string,
	number: number,
	name: (width: "short" | "long") => string,
): string {
	if (part.length < 3) return digits(number, part);
	return name(part.length === 3 ? "short" : "long");
}

function yearText(part: string, now: Date): string {
	const year = now.getFullYear();
	return part.length < 3 ? digits(year % 100, "yy") : String(year);
}

/** What the parts of a picture read, by the letters they are made of. */
const WRITERS: Readonly<Record<string, (part: string, written: Written) => string>> = {
	d: (part, { now, name }) => nameOrNumber(part, now.getDate(), (weekday) => name({ weekday })),
	M: (part, { now, name }) => nameOrNumber(part, now.getMonth() + 1, (month) => name({ month })),
	y: (part, { now }) => yearText(part, now),
	H: (part, { now }) => digits(now.getHours(), part),
	h: (part, { now }) => digits(now.getHours() % 12 || 12, part),
	m: (part, { now }) => digits(now.getMinutes(), part),
	s: (part, { now }) => digits(now.getSeconds(), part),
};

/** The letters that mean the same in capitals. */
const SMALL: Readonly<Record<string, string>> = { D: "d", Y: "y" };

/** What a part of a picture reads. */
function partText(part: string, written: Written): string {
	if (part.startsWith("'")) return part.slice(1, -1);
	if (part.includes("/")) return written.now.getHours() < 12 ? "AM" : "PM";
	const letter = part.charAt(0);
	return WRITERS[SMALL[letter] ?? letter]?.(part, written) ?? part;
}

/** A time as a picture of a DATE or TIME field writes it, with the names of days and months in a language. */
export function writeDate(picture: string, now: Date, language: string): string {
	const name = (options: Intl.DateTimeFormatOptions) => formatIn(language, options).format(now);
	return picture.replace(PARTS, (part) => partText(part, { now, name }));
}
