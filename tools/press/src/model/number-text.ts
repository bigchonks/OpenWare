const ROMAN: readonly (readonly [number, string])[] = [
	[1000, "m"],
	[900, "cm"],
	[500, "d"],
	[400, "cd"],
	[100, "c"],
	[90, "xc"],
	[50, "l"],
	[40, "xl"],
	[10, "x"],
	[9, "ix"],
	[5, "v"],
	[4, "iv"],
	[1, "i"],
];

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** The largest number written in letters or Roman numerals, whose length grows with it. */
const MOST_LETTERED = 5000;

/** The words that numbers below twenty have. */
const ONES =
	"zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
		" ",
	);

const TENS = "- ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** The largest number written in words. */
const MOST_SPELLED = 999_999;

/** The ordinals that are not made by adding th. */
const ORDINALS: ReadonlyMap<string, string> = new Map([
	["one", "first"],
	["two", "second"],
	["three", "third"],
	["five", "fifth"],
	["eight", "eighth"],
	["nine", "ninth"],
	["twelve", "twelfth"],
]);

function roman(value: number): string {
	let left = value;
	let written = "";
	for (const [size, letters] of ROMAN) {
		written += letters.repeat(Math.floor(left / size));
		left %= size;
	}
	return written;
}

/** a to z, then aa, bb and so on. */
function letters(value: number): string {
	return (LETTERS[(value - 1) % LETTERS.length] ?? "").repeat(Math.ceil(value / LETTERS.length));
}

/** A number below a hundred in words. */
function smallWords(value: number): string {
	if (value < ONES.length) return ONES[value] ?? "";
	const tens = TENS[Math.floor(value / 10)] ?? "";
	return value % 10 === 0 ? tens : `${tens}-${ONES[value % 10]}`;
}

/** A number in words, such as one hundred twenty-three. */
function words(value: number): string {
	const [size, name] = value < 1000 ? [100, "hundred"] : [1000, "thousand"];
	if (value < size) return smallWords(value);
	const rest = value % size;
	const start = `${words(Math.floor(value / size))} ${name}`;
	return rest === 0 ? start : `${start} ${words(rest)}`;
}

/** A number's place in an order in words, such as twenty-first. */
function ordinalWords(value: number): string {
	return words(value).replace(
		/[a-z]+$/,
		(last) => ORDINALS.get(last) ?? `${last.replace(/y$/, "ie")}th`,
	);
}

/** A number's place in an order, such as 21st. */
function ordinal(value: number): string {
	const isTeen = Math.floor(value / 10) % 10 === 1;
	const ending = isTeen ? undefined : ["th", "st", "nd", "rd"][value % 10];
	return `${value}${ending ?? "th"}`;
}

function capitalised(text: string): string {
	return text.slice(0, 1).toUpperCase() + text.slice(1);
}

/** A way to write numbers, and the numbers it can write. */
interface Writer {
	readonly least: number;
	readonly most: number;
	write(value: number): string;
}

const LETTERED = { least: 1, most: MOST_LETTERED };
const COUNTED = { least: 0, most: Number.MAX_SAFE_INTEGER };
const SPELLED = { least: 0, most: MOST_SPELLED };

/** How each w:numFmt that is more than the number itself writes it. */
const WRITERS: ReadonlyMap<string, Writer> = new Map([
	["lowerRoman", { ...LETTERED, write: roman }],
	["upperRoman", { ...LETTERED, write: (value: number) => roman(value).toUpperCase() }],
	["lowerLetter", { ...LETTERED, write: letters }],
	["upperLetter", { ...LETTERED, write: (value: number) => letters(value).toUpperCase() }],
	["numberInDash", { ...COUNTED, write: (value: number) => `- ${value} -` }],
	["ordinal", { ...COUNTED, write: ordinal }],
	["cardinalText", { ...SPELLED, write: (value: number) => capitalised(words(value)) }],
	["ordinalText", { ...SPELLED, write: (value: number) => capitalised(ordinalWords(value)) }],
]);

/**
 * A number as a list's w:numFmt writes it, or as a custom one's w:format does, such as 001, 002, 003, ....
 * Formats not known here, and numbers that one has no way to write, read as decimal.
 */
export function numberText(value: number, format: string): string {
	if (format === "none") return "";
	if (format === "decimalZero") return String(value).padStart(2, "0");
	const [, padded] = /^(0+1),/.exec(format) ?? [];
	if (padded !== undefined) return String(value).padStart(padded.length, "0");
	const writer = WRITERS.get(format);
	if (writer === undefined || value < writer.least || value > writer.most) return String(value);
	return writer.write(value);
}
