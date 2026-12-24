import type { ListFormat } from "./format-lists.ts";
import { labelElements, newLevel } from "./new-list.ts";
import {
	formatElement,
	type LibraryNumber,
	LOWER_DECIMAL,
	LOWER_NUMBERS,
	type NumberStyle,
	writtenFormat,
} from "./number-library.ts";
import { numberText } from "./number-text.ts";
import { bulletLabel, type ListLevel } from "./numbering.ts";
import { element, numberAttribute, type XmlElement } from "./xml.ts";

/** What stands for the number in a format, whatever level it is given to. */
export const NUMBER = "%1";

/** The numbers that the name of a format shows. */
const SAMPLES = [1, 2, 3];

/** What the label of a level with a number is made of. */
export interface NumberParts {
	readonly style: NumberStyle;
	/** The number and the text around it, %1 standing for the number. */
	readonly text: string;
	/** Its w:lvlJc. */
	readonly align: string;
	/** Its character properties, a w:rPr. */
	readonly look: XmlElement;
}

const NO_LOOK = element("w:rPr");

/** The number's text as the level `at`, from 0, writes it, where each level's number has a place of its own. */
function levelText(text: string, at: number): XmlElement {
	return element("w:lvlText", { "w:val": text.replace(NUMBER, `%${at + 1}`) });
}

function numberElements({ style, text, align, look }: NumberParts, at: number): XmlElement[] {
	return [
		formatElement(style),
		levelText(text, at),
		element("w:lvlJc", { "w:val": align }),
		...(look.children.length === 0 ? [] : [look]),
	];
}

function plainParts({ style, text }: LibraryNumber): NumberParts {
	return { style, text, align: "left", look: NO_LOOK };
}

/** The level `at` of a new list below the ones that have its format: a., i. and 1. in turn. */
function lowerLevel(at: number): XmlElement {
	const { number, align, hanging } =
		LOWER_NUMBERS[(at - 1) % LOWER_NUMBERS.length] ?? LOWER_DECIMAL;
	return newLevel(at, numberElements({ ...plainParts(number), align }, at), hanging);
}

/** A level's text with %1 for its own number, or undefined for a bullet and for one that shows other levels' numbers too. */
export function numberFormatText(level: ListLevel): string | undefined {
	if (bulletLabel(level) !== undefined) return undefined;
	const own = `%${numberAttribute(level.element, "w:ilvl", 0) + 1}`;
	if (/%[1-9]/.test(level.text.replace(own, ""))) return undefined;
	return level.text.replace(own, NUMBER);
}

/** The character properties that a level gives its number, without a w:rFonts that names no font. */
function ownLook({ label }: ListLevel): XmlElement[] {
	const namesNothing = ({ name, attributes }: XmlElement) =>
		name === "w:rFonts" && Object.keys(attributes).every((each) => each === "w:hint");
	return [...label.values()].filter((each) => !namesNothing(each));
}

function keyOf(format: string, text: string, align: string, look: readonly XmlElement[]): string {
	return JSON.stringify([format, text, align, look]);
}

/** What tells a level's number format from the document's others: how it reads, stands and looks. Undefined for any but numbers of one level. */
export function numberKey(level: ListLevel): string | undefined {
	const text = numberFormatText(level);
	const align = level.align === "start" ? "left" : level.align;
	return text === undefined ? undefined : keyOf(level.format, text, align, ownLook(level));
}

/** The key of a level that has a format of the library with nothing changed. */
export function libraryKey({ style, text }: LibraryNumber): string {
	return keyOf(writtenFormat(style), text, "left", []);
}

/** What the first three numbers of a list read in a format. */
export function sampleLabels(format: string, text: string): string[] {
	return SAMPLES.map((value) => text.replace(NUMBER, () => numberText(value, format)));
}

/** The first three numbers of a level's format, as the library names its own. */
export function numberName(level: ListLevel): string {
	return sampleLabels(level.format, numberFormatText(level) ?? "").join(" ");
}

/** The format that gives paragraphs numbers of the user's own, whatever list is beside them. */
export function ownNumberFormat(parts: NumberParts): ListFormat {
	return { labelAt: (at) => numberElements(parts, at), lowerLevel, isIn: () => false };
}

/** The format that gives paragraphs numbers of the library. */
export function libraryNumberFormat(number: LibraryNumber): ListFormat {
	const format = writtenFormat(number.style);
	return {
		...ownNumberFormat(plainParts(number)),
		isIn: (level) => level.format === format && numberFormatText(level) === number.text,
	};
}

/** The format that gives paragraphs the numbers that a level of the document has. */
export function levelNumberFormat(source: ListLevel): ListFormat {
	const text = numberFormatText(source) ?? "";
	const label = labelElements(source.element);
	return {
		labelAt: (at) => label.map((each) => (each.name === "w:lvlText" ? levelText(text, at) : each)),
		lowerLevel,
		isIn: (level) => numberKey(level) === numberKey(source),
	};
}
