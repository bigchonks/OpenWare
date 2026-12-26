import { afterTab, type TabStops } from "./tab-stops.ts";

/** A paragraph with what breaking it into lines takes. Lengths are points. */
export interface MeasuredParagraph {
	readonly text: string;
	/** The width of each of its characters. That of a tab depends on its line. */
	readonly widths: readonly number[];
	readonly align: string;
	/** Whether its lines start at the right, where the margin and indent are then too. */
	readonly isRightToLeft?: boolean;
	/** Where its lines start, and how much further in its first one does. */
	readonly marginLeft: number;
	readonly indent: number;
	/** Where its tabs go. Without them each is as wide as `widths` tells. */
	readonly tabs?: TabStops;
}

/** Some of a paragraph as one of its lines. */
interface BrokenLine {
	/** Where the line after it starts, one past the paragraph's end when there is none. */
	readonly next: number;
	/** The widths of its characters, without the last one of a line that goes on. */
	readonly widths: readonly number[];
}

/** A line as it is drawn. The text's paragraphs are joined by "\n", and each offset of it is in one line. */
export interface TextLine {
	/** The first and last place of the text cursor in it, as offsets in the text. */
	readonly start: number;
	readonly end: number;
	/** How far right each of those places is, from the first to the last. */
	readonly places: readonly number[];
}

/** After these a line may break: spaces, hyphens and dashes, and the characters of scripts that put no space between words. */
const BREAKS_AFTER = /[ \t\-\u2010\u2012-\u2014\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/;

/** What takes no room at a line's end. */
const HANGS = /[ \t]/;

/** The share of a line's free width that lies before it. */
const FREE_BEFORE: Readonly<Record<string, number>> = { ctr: 0.5, r: 1 };

/** What ends the text that a tab lines up. */
const ENDS_TABBED = /[\t\v]/;

/** The width of the text from `start` up to the next tab or line break, and of what of it comes before its decimal point. */
function tabbedWidths({ text, widths }: MeasuredParagraph, start: number) {
	let width = 0;
	let beforePoint: number | undefined;
	for (let at = start; at < text.length && !ENDS_TABBED.test(text.charAt(at)); at++) {
		if (text.charAt(at) === ".") beforePoint ??= width;
		width += widths[at] ?? 0;
	}
	return { width, beforePoint: beforePoint ?? width };
}

/** The width of the character at `at`, which starts `from` points from the text's left edge. */
function widthAt(paragraph: MeasuredParagraph, at: number, from: number): number {
	const { text, widths, tabs, marginLeft } = paragraph;
	if (tabs === undefined || text.charAt(at) !== "\t") return widths[at] ?? 0;
	return afterTab(tabs, { from, marginLeft, ...tabbedWidths(paragraph, at + 1) }) - from;
}

/** Where the line goes on that has no room for the character at `at`: after the last place it may break, or there where it has none. */
function breakPlace(start: number, lastBreak: number, at: number): number {
	return lastBreak > start ? lastBreak : at;
}

/** Breaks off the line from `start`, which begins `inset` points from the left edge of a text `width` points wide. */
function breakLine(
	paragraph: MeasuredParagraph,
	start: number,
	{ inset, width }: { inset: number; width: number },
): BrokenLine {
	const { text } = paragraph;
	const widths: number[] = [];
	let right = inset;
	let lastBreak = start;
	for (let at = start; at < text.length; at++) {
		const character = text.charAt(at);
		if (character === "\v") return { next: at + 1, widths };
		const own = widthAt(paragraph, at, right);
		right += own;
		// Spaces and tabs at a line's end hang out of it, and a line holds one character at least.
		if (right > width && at > start && !HANGS.test(character)) {
			const next = breakPlace(start, lastBreak, at);
			return { next, widths: widths.slice(0, next - 1 - start) };
		}
		widths.push(own);
		if (BREAKS_AFTER.test(character)) lastBreak = at + 1;
	}
	return { next: text.length + 1, widths };
}

/** How far right of the first place each place in a line is, for the characters' widths. */
function placesOf(widths: readonly number[]): number[] {
	const places = [0];
	for (const width of widths) places.push((places.at(-1) ?? 0) + width);
	return places;
}

function paragraphLines(paragraph: MeasuredParagraph, offset: number, width: number): TextLine[] {
	const lines: TextLine[] = [];
	let start = 0;
	while (start <= paragraph.text.length) {
		const inset = paragraph.marginLeft + (start === 0 ? paragraph.indent : 0);
		const { next, widths } = breakLine(paragraph, start, { inset, width });
		const places = placesOf(widths);
		// Text that does not wrap has no width to lie in: its lines are aligned with each other alone.
		const free = (Number.isFinite(width) ? width - inset : 0) - (places.at(-1) ?? 0);
		const left = paragraph.isRightToLeft ? 0 : inset;
		const before = left + free * (FREE_BEFORE[paragraph.align] ?? 0);
		lines.push({
			start: offset + start,
			end: offset + next - 1,
			places: places.map((place) => before + place),
		});
		start = next;
	}
	return lines;
}

/** Breaks a text into the lines it is drawn in, `width` points wide, or Infinity for text that does not wrap. */
export function textLines(paragraphs: readonly MeasuredParagraph[], width: number): TextLine[] {
	const lines: TextLine[] = [];
	let offset = 0;
	for (const paragraph of paragraphs) {
		// One by one, as a text may have more lines than a call takes arguments.
		for (const line of paragraphLines(paragraph, offset, width)) lines.push(line);
		offset += paragraph.text.length + 1;
	}
	return lines;
}
