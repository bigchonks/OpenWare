import { element, type XmlElement } from "./xml.ts";

/** The number styles of Define New Number Format in its order, and what w:numFmt writes for each. */
const WRITTEN_STYLES = {
	"(none)": "none",
	"1, 2, 3, …": "decimal",
	"I, II, III, …": "upperRoman",
	"i, ii, iii, …": "lowerRoman",
	"A, B, C, …": "upperLetter",
	"a, b, c, …": "lowerLetter",
	"1st, 2nd, 3rd…": "ordinal",
	"One, Two, Three…": "cardinalText",
	"First, Second, Third…": "ordinalText",
	"01, 02, 03…": "decimalZero",
	"001, 002, 003…": "001, 002, 003, ...",
	"0001, 0002, 0003…": "0001, 0002, 0003, ...",
	"00001, 00002, 00003…": "00001, 00002, 00003, ...",
} as const;

export type NumberStyle = keyof typeof WRITTEN_STYLES;

export const NUMBER_STYLES = Object.keys(WRITTEN_STYLES) as NumberStyle[];

/** The number style that is chosen at first. */
export const USUAL_NUMBER_STYLE: NumberStyle = "1, 2, 3, …";

const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const WORD_2010 = "http://schemas.microsoft.com/office/word/2010/wordml";

/** The format of a list's level that a number style stands for. */
export function writtenFormat(style: NumberStyle): string {
	return WRITTEN_STYLES[style];
}

/** The element of a w:lvl for a number style. Programs before Word 2010 know no custom ones, so they get decimal in its place. */
export function formatElement(style: NumberStyle): XmlElement {
	const format = writtenFormat(style);
	if (!format.startsWith("00")) return element("w:numFmt", { "w:val": format });
	return element("mc:AlternateContent", { "xmlns:mc": COMPATIBILITY }, [
		element("mc:Choice", { Requires: "w14", "xmlns:w14": WORD_2010 }, [
			element("w:numFmt", { "w:val": "custom", "w:format": format }),
		]),
		element("mc:Fallback", {}, [element("w:numFmt", { "w:val": "decimal" })]),
	]);
}

/** A number format of the Numbering Library. */
export interface LibraryNumber {
	/** Its name as commands take it: its first three numbers. */
	readonly name: string;
	readonly style: NumberStyle;
	/** The number and the text around it, %1 standing for the number. */
	readonly text: string;
}

export const FIRST_NUMBER: LibraryNumber = {
	name: "1. 2. 3.",
	style: USUAL_NUMBER_STYLE,
	text: "%1.",
};

const LOWER_LETTERS: LibraryNumber = { name: "a. b. c.", style: "a, b, c, …", text: "%1." };
const LOWER_ROMAN: LibraryNumber = { name: "i. ii. iii.", style: "i, ii, iii, …", text: "%1." };

/** The Numbering Library in the order the menu shows it. */
export const NUMBER_LIBRARY: readonly LibraryNumber[] = [
	FIRST_NUMBER,
	{ name: "1) 2) 3)", style: "1, 2, 3, …", text: "%1)" },
	{ name: "I. II. III.", style: "I, II, III, …", text: "%1." },
	{ name: "A. B. C.", style: "A, B, C, …", text: "%1." },
	{ name: "a) b) c)", style: "a, b, c, …", text: "%1)" },
	LOWER_LETTERS,
	LOWER_ROMAN,
];

/** The number format of a level below the first of a new list, and how it stands before the text. */
interface LowerNumber {
	readonly number: LibraryNumber;
	/** Its w:lvlJc. */
	readonly align: string;
	/** How far it hangs before the text in points. */
	readonly hanging: number;
}

export const LOWER_DECIMAL: LowerNumber = { number: FIRST_NUMBER, align: "left", hanging: 18 };

/** The number formats that the levels of a new list below its first have in turn. */
export const LOWER_NUMBERS: readonly LowerNumber[] = [
	{ number: LOWER_LETTERS, align: "left", hanging: 18 },
	{ number: LOWER_ROMAN, align: "right", hanging: 9 },
	LOWER_DECIMAL,
];
