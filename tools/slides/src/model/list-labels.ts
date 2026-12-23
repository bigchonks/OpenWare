import type { XmlElement } from "./xml.ts";

/** A paragraph as its list counts it. */
export interface ListItem {
	readonly level: number;
	/** The a:buChar, a:buAutoNum or other bullet element that applies to it. */
	readonly bullet: XmlElement | undefined;
}

const ROMAN: readonly (readonly [number, string])[] = [
	[1000, "M"],
	[900, "CM"],
	[500, "D"],
	[400, "CD"],
	[100, "C"],
	[90, "XC"],
	[50, "L"],
	[40, "XL"],
	[10, "X"],
	[9, "IX"],
	[5, "V"],
	[4, "IV"],
	[1, "I"],
];
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The largest number written as letters or Roman numerals, past which they grow without end. */
const MAX_WORDED = 3999;

function romanNumeral(value: number): string {
	let left = value;
	let written = "";
	for (const [worth, letters] of ROMAN) {
		written += letters.repeat(Math.floor(left / worth));
		left %= worth;
	}
	return written;
}

/** A, B to Z, then AA, BB and so on, as presentation editors letter a list. */
function letters(value: number): string {
	const letter = LETTERS[(value - 1) % LETTERS.length] ?? "";
	return letter.repeat(Math.ceil(value / LETTERS.length));
}

function numeral(type: string, value: number): string {
	if (value > MAX_WORDED || type.startsWith("arabic")) return String(value);
	const written = type.startsWith("roman") ? romanNumeral(value) : letters(value);
	return type.includes("Lc") ? written.toLowerCase() : written;
}

/** A number in the style a:buAutoNum's type names, such as 1. for arabicPeriod. */
function numberLabel(type: string, value: number): string {
	const written = numeral(type, value);
	if (type.endsWith("ParenBoth")) return `(${written})`;
	if (type.endsWith("ParenR")) return `${written})`;
	return type.endsWith("Period") ? `${written}.` : written;
}

/** What the list of a text draws before each of its paragraphs: a bullet, a number with its punctuation, or nothing. */
export function listLabels(items: readonly ListItem[]): string[] {
	/** The numbering each level is in: its type and the last number given. */
	const running: ({ type: string; value: number } | undefined)[] = [];
	return items.map(({ level, bullet }) => {
		running.length = Math.min(running.length, level);
		if (bullet?.name !== "a:buAutoNum") {
			running.length = Math.min(running.length, level - 1);
			return bullet?.name === "a:buChar" ? (bullet.attributes.char ?? "") : "";
		}
		const type = bullet.attributes.type ?? "arabicPeriod";
		const start = Number.parseInt(bullet.attributes.startAt ?? "1", 10) || 1;
		const before = running[level - 1];
		const value = before?.type === type ? before.value + 1 : start;
		running[level - 1] = { type, value };
		return numberLabel(type, value);
	});
}
