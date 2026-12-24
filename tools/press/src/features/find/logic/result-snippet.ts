/** How much of the text before and after a match a result shows. */
const BEFORE = 24;
const AFTER = 60;

/** A match with some of the text around it. */
export interface Snippet {
	readonly before: string;
	readonly match: string;
	readonly after: string;
}

/** Text on one line, without the characters that stand for objects and breaks. */
function onOneLine(text: string): string {
	return text.replace(/[\s\uFFFC]+/g, " ");
}

/** The stretch of a text from `start` to `end` with what stands around it in its paragraphs, which "\n" parts, cut at the ends of words. */
export function resultSnippet(text: string, start: number, end: number): Snippet {
	const first = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
	const nextMark = text.indexOf("\n", end);
	const last = nextMark < 0 ? text.length : nextMark;
	const from = Math.max(first, start - BEFORE);
	const to = Math.min(last, end + AFTER);
	const before = onOneLine(text.slice(from, start));
	const after = onOneLine(text.slice(end, to));
	return {
		before: from === first ? before : `…${before.replace(/^\S*\s/, "")}`,
		match: onOneLine(text.slice(start, end)),
		after: to === last ? after : `${after.replace(/\s\S*$/, "")}…`,
	};
}
