/** Some text and the link it has. */
interface LinkedRun<Link> {
	readonly text: string;
	readonly link: Link | null;
}

/** The characters of a text that one link is on. */
export interface LinkedRange<Link> {
	readonly start: number;
	readonly end: number;
	readonly link: Link;
}

/** The links in a text, given its paragraphs, whose ends count as a character each. Runs beside each other whose links have the same key are one link. */
export function linkedRanges<Link>(
	paragraphs: readonly { readonly runs: readonly LinkedRun<Link>[] }[],
	keyOf: (link: Link) => string,
): LinkedRange<Link>[] {
	const ranges: LinkedRange<Link>[] = [];
	let start = 0;
	for (const { runs } of paragraphs) {
		for (const { text, link } of runs) {
			const end = start + text.length;
			const last = ranges.at(-1);
			const goesOn = link !== null && last?.end === start && keyOf(last.link) === keyOf(link);
			if (goesOn) ranges.pop();
			if (link !== null) ranges.push({ start: goesOn ? last.start : start, end, link });
			start = end;
		}
		start += 1;
	}
	return ranges;
}
