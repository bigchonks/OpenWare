/** A paragraph with what breaking it into lines takes. Lengths are points. */
export interface MeasuredParagraph {
	readonly text: string;
	/** The width of each of its characters. */
	readonly widths: readonly number[];
	readonly align: string;
	/** Whether its lines start at the right, where the margin and indent are then too. */
	readonly isRightToLeft?: boolean;
	/** Where its lines start, and how much further in its first one does. */
	readonly marginLeft: number;
	readonly indent: number;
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

/** The share of a line's free width that lies before it. */
const FREE_BEFORE: Readonly<Record<string, number>> = { ctr: 0.5, r: 1 };

/** Where the line after the one from `start` starts, one past the paragraph's end when there is none. */
function nextStart({ text, widths }: MeasuredParagraph, start: number, room: number): number {
	let used = 0;
	let lastBreak = start;
	for (let at = start; at < text.length; at++) {
		const character = text.charAt(at);
		if (character === "\v") return at + 1;
		used += widths[at] ?? 0;
		// Spaces at a line's end hang out of it, and a line holds one character at least.
		if (used > room && at > start && character !== " ") return lastBreak > start ? lastBreak : at;
		if (BREAKS_AFTER.test(character)) lastBreak = at + 1;
	}
	return text.length + 1;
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
		const next = nextStart(paragraph, start, width - inset);
		const places = placesOf(paragraph.widths.slice(start, next - 1));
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
