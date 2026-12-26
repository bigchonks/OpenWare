/** The languages whose date formats Slides offers, by the names that commands take. */
export const DATE_LANGUAGES = {
	"English (United Kingdom)": "en-GB",
	"English (United States)": "en-US",
} as const;

export type DateLanguage = keyof typeof DATE_LANGUAGES;

type Write = (now: Date, tag: string) => string;

/** Writes a date as its language does with these options, its spaces plain ones. */
function written(now: Date, tag: string, options: Intl.DateTimeFormatOptions): string {
	return new Intl.DateTimeFormat(tag, options).format(now).replace(/[\u00a0\u202f]/g, " ");
}

/** The parts of a date that some formats put together themselves. */
function partsOf(now: Date, tag: string) {
	const part = (options: Intl.DateTimeFormatOptions) => written(now, tag, options);
	return {
		day: part({ day: "numeric" }),
		month: part({ month: "long" }),
		shortMonth: part({ month: "short" }),
		year: part({ year: "numeric" }),
		shortYear: part({ year: "2-digit" }),
	};
}

const shortDate: Write = (now, tag) =>
	written(now, tag, { day: "numeric", month: "numeric", year: "numeric" });

/** Makes the format that writes the time with these options besides the hour and minute. */
function timeWith(options: Intl.DateTimeFormatOptions): Write {
	return (now, tag) => written(now, tag, { hour: "numeric", minute: "2-digit", ...options });
}

const time = timeWith({});
const timeWithSeconds = timeWith({ second: "2-digit" });

/** The formats in the order of Office Open XML's date fields, from datetime1. */
const FORMATS: readonly Write[] = [
	shortDate,
	(now, tag) =>
		written(now, tag, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
	(now, tag) => {
		const { day, month, year } = partsOf(now, tag);
		return `${day} ${month} ${year}`;
	},
	(now, tag) => {
		const { day, month, year } = partsOf(now, tag);
		return `${month} ${day}, ${year}`;
	},
	(now, tag) => {
		const { day, shortMonth, shortYear } = partsOf(now, tag);
		return `${day}-${shortMonth}-${shortYear}`;
	},
	(now, tag) => {
		const { month, shortYear } = partsOf(now, tag);
		return `${month} ${shortYear}`;
	},
	(now, tag) => {
		const { shortMonth, shortYear } = partsOf(now, tag);
		return `${shortMonth}-${shortYear}`;
	},
	(now, tag) => `${shortDate(now, tag)} ${time(now, tag)}`,
	(now, tag) => `${shortDate(now, tag)} ${timeWithSeconds(now, tag)}`,
	timeWith({ hourCycle: "h23" }),
	timeWith({ hourCycle: "h23", second: "2-digit" }),
	timeWith({ hour12: true }),
	timeWith({ hour12: true, second: "2-digit" }),
];

/** How many formats a date can be written in. */
export const DATE_FORMAT_COUNT = FORMATS.length;

/** The language of the date formats for a browser's language: British English unless that is US English. */
export function dateLanguage(browserLanguage: string): DateLanguage {
	return browserLanguage.toLowerCase() === "en-us"
		? "English (United States)"
		: "English (United Kingdom)";
}

/** A date in the format at a position from 1, or in the first where there is none, as the language with a BCP 47 tag writes it. */
export function dateText(now: Date, format: number, tag: string): string {
	const write = FORMATS[format - 1] ?? shortDate;
	return write(now, tag);
}

/** A date in each of the formats, in order. */
export function dateTexts(now: Date, tag: string): string[] {
	return FORMATS.map((write) => write(now, tag));
}
