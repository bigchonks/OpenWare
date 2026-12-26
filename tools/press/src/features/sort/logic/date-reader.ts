/** The parts of a date as they are written, the month as its number. */
interface WrittenDate {
	readonly year: string;
	readonly month: number;
	readonly day: number;
}

/** A date with its year first, as in 2026-12-26 and 2026年12月26日. */
const YEAR_FIRST = /(?<!\d)(\d{4})[-./年년]\s?(\d{1,2})[-./月월]\s?(\d{1,2})(?!\d)/u;
/** A date with its year last, as in 26/12/2026 and 26.12.26. */
const YEAR_LAST = /(?<!\d)(\d{1,2})[-./]\s?(\d{1,2})[-./]\s?(\d{4}|\d{2})(?!\d)/u;
const WORDS = /[\p{L}\p{M}]+|\d+/gu;

/** The two-digit years from this one on are of the last century. */
const LAST_CENTURY = 30;
/** The year of a date that names none, which has a 29 February. */
const NO_YEAR = "1904";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

function monthName(format: Intl.DateTimeFormat, number: number): string {
	const parts = format.formatToParts(new Date(`2000-${String(number).padStart(2, "0")}-15`));
	const name = parts.find(({ type }) => type === "month")?.value ?? "";
	return name.toLowerCase().replace(/\.$/, "");
}

/** The ways that a language writes the name of a month: in full and short, alone and after a day, which changes it in some. */
function monthFormats(language: string): Intl.DateTimeFormat[] {
	const plain = { calendar: "gregory", timeZone: "UTC" };
	return (["long", "short"] as const).flatMap((month) => [
		new Intl.DateTimeFormat(language, { ...plain, month }),
		new Intl.DateTimeFormat(language, { ...plain, month, day: "numeric" }),
	]);
}

/** The months by their names in a language and in English. */
function monthNames(language: string): ReadonlyMap<string, number> {
	const formats = ["en", language].flatMap(monthFormats);
	return new Map(
		formats.flatMap((format) =>
			MONTHS.map((number) => [monthName(format, number), number] as const),
		),
	);
}

/** Whether a language writes the month before the day, as American English does. */
function isMonthFirst(language: string): boolean {
	const parts = new Intl.DateTimeFormat(language, { dateStyle: "short" }).formatToParts(
		new Date("2000-01-15"),
	);
	return parts[0]?.type === "month";
}

function yearFirst(text: string): WrittenDate | undefined {
	const [, year, month, day] = YEAR_FIRST.exec(text) ?? [];
	if (year === undefined) return undefined;
	return { year, month: Number(month), day: Number(day) };
}

/** The date in numbers with its year last. Its first number is the month where the language or a second one past 12 says so. */
function yearLast(text: string, monthFirst: boolean): WrittenDate | undefined {
	const [, first, second, year] = YEAR_LAST.exec(text) ?? [];
	if (year === undefined) return undefined;
	const [one, other] = [Number(first), Number(second)];
	const isSwapped = monthFirst ? one <= 12 : other > 12;
	return isSwapped ? { year, month: one, day: other } : { year, month: other, day: one };
}

/** The first number among some words, one of which may stand before it, as in 26 de diciembre. */
function numberNear(words: readonly string[]): string | undefined {
	return words.slice(0, 2).find((word) => /^\d+$/.test(word));
}

function isDay(text: string | undefined): text is string {
	return text !== undefined && text.length <= 2;
}

/** The day and the year written after a month, as in December 26, 2026 and May 2026. */
function dayAndYear(after: readonly string[]): Omit<WrittenDate, "month"> | undefined {
	const next = numberNear(after);
	if (next === undefined) return undefined;
	if (!isDay(next)) return { day: 1, year: next };
	const year = numberNear(after.slice(after.indexOf(next) + 1));
	return { day: Number(next), year: year ?? NO_YEAR };
}

/** The date around the name of a month, whose day stands before it, as in 26 December 2026, or after it. */
function named(text: string, names: ReadonlyMap<string, number>): WrittenDate | undefined {
	const words = text.toLowerCase().match(WORDS) ?? [];
	const at = words.findIndex((word) => names.has(word));
	const month = names.get(words[at] ?? "");
	if (month === undefined) return undefined;
	const before = numberNear(words.slice(0, at).reverse());
	const after = words.slice(at + 1);
	if (isDay(before)) return { month, day: Number(before), year: numberNear(after) ?? NO_YEAR };
	const rest = dayAndYear(after);
	return rest && { month, ...rest };
}

/** A year in full, one of two digits being from 1930 to 2029. */
function fullYear(year: string): number {
	const number = Number(year);
	if (year.length > 2) return number;
	return number + (number < LAST_CENTURY ? 2000 : 1900);
}

/** A number that grows with the date, or undefined where there is no such day. */
function growingNumber({ year, month, day }: WrittenDate): number | undefined {
	const isReal = month >= 1 && month <= 12 && day >= 1 && day <= 31;
	return isReal ? (fullYear(year) * 100 + month) * 100 + day : undefined;
}

/** Makes a function that finds the date in a text as a language writes dates, as a number that grows with it. */
export function dateReader(language: string): (text: string) => number | undefined {
	const names = monthNames(language);
	const monthFirst = isMonthFirst(language);
	return (text) => {
		const date = yearFirst(text) ?? yearLast(text, monthFirst) ?? named(text, names);
		return date && growingNumber(date);
	};
}
