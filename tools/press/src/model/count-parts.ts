import type { PressWordCount } from "@openware/tool-sdk/headless";
import { countText, type TextCount } from "./count-text.ts";
import { OBJECT, readInline } from "./inline.ts";
import type { Layout, PlacedLine } from "./layout.ts";
import { isWhole, type TextPart } from "./text-parts.ts";
import type { XmlElement } from "./xml.ts";

/** The text of a part as it is counted, without deleted text, objects and the marks of notes. */
function countedText({ paragraph, from, to }: TextPart): string {
	return readInline(paragraph.element)
		.pieces.filter(({ change }) => change !== "deleted")
		.map(({ text, start }) => text.slice(Math.max(0, from - start), Math.max(0, to - start)))
		.join("")
		.replaceAll(OBJECT, "");
}

const counts = new WeakMap<XmlElement, TextCount>();

/** What a part holds, kept for whole paragraphs since every edit counts the document again. */
function countPart(part: TextPart): TextCount {
	if (!isWhole(part)) return countText(countedText(part));
	const { element } = part.paragraph;
	const known = counts.get(element);
	if (known !== undefined) return known;
	const count = countText(countedText(part));
	counts.set(element, count);
	return count;
}

function sum(values: readonly number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** How many words some parts of the text hold together. */
export function countWords(parts: readonly TextPart[]): number {
	return sum(parts.map((part) => countPart(part).words));
}

/** The lines that show a part; an empty paragraph has one, which holds none of its text. */
export function linesOf({ lines }: Layout, { paragraph, from, to }: TextPart): PlacedLine[] {
	return (lines.get(paragraph) ?? []).filter(({ box: { line } }) => {
		if (line.start === line.end) return from <= line.start && line.start <= to;
		return line.start < to && line.end > from;
	});
}

/** What some parts of the text hold together. Empty paragraphs and their lines do not count. */
export function countParts(
	layout: Layout,
	parts: readonly TextPart[],
): Omit<PressWordCount, "pages"> {
	const withText = parts.filter((part) => countPart(part).characters > 0);
	return {
		words: countWords(withText),
		characters: sum(parts.map((part) => countPart(part).characters)),
		charactersWithSpaces: sum(parts.map((part) => countPart(part).charactersWithSpaces)),
		paragraphs: withText.length,
		lines: sum(withText.map((part) => linesOf(layout, part).length)),
	};
}
