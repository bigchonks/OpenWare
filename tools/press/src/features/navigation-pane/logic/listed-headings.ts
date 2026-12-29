/** A heading as the pane gets it. */
interface Outlined {
	readonly text: string;
	readonly level: number;
}

/** A heading as the pane lists it. */
export interface ListedHeading extends Outlined {
	/** Its number among the headings of the document, from 1. */
	readonly number: number;
	/** What tells it from the others while the document changes: its text, and which one of that text it is. */
	readonly key: string;
	/** The headings below it, up to the next one of its level or a higher one. */
	readonly lower: readonly Outlined[];
}

function lowerHeadings(headings: readonly Outlined[], at: number): readonly Outlined[] {
	const level = headings[at]?.level ?? 0;
	let end = at + 1;
	while ((headings[end]?.level ?? 0) > level) end += 1;
	return headings.slice(at + 1, end);
}

/** The headings of a document with what the pane tells of each. */
export function listedHeadings(headings: readonly Outlined[]): readonly ListedHeading[] {
	const counts = new Map<string, number>();
	return headings.map(({ text, level }, at) => {
		const count = counts.get(text) ?? 0;
		counts.set(text, count + 1);
		const lower = lowerHeadings(headings, at);
		return { text, level, number: at + 1, key: `${count} ${text}`, lower };
	});
}
