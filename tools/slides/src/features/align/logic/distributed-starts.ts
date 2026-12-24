interface Span {
	readonly start: number;
	readonly size: number;
}

/** From the start of the first span to the end of the last. */
function areaBetween(first: Span, last: Span): Span {
	return { start: first.start, size: last.start + last.size - first.start };
}

/**
 * Where each of `spans` starts once the gaps between them are equal, in the order they are given.
 * They fill `area`, or without one the outermost two stay in place. They overlap evenly where they
 * are too large for it, and a single one lies in the middle.
 */
export function distributedStarts(spans: readonly Span[], area?: Span): number[] {
	const sorted = [...spans.entries()].sort(([, one], [, other]) => one.start - other.start);
	const [first, last] = [sorted[0]?.[1], sorted.at(-1)?.[1]];
	if (first === undefined || last === undefined) return [];
	const { start, size } = area ?? areaBetween(first, last);
	const free = size - spans.reduce((sum, span) => sum + span.size, 0);
	const gap = spans.length === 1 ? free / 2 : free / (spans.length - 1);
	const starts: number[] = [];
	let next = spans.length === 1 ? start + gap : start;
	for (const [index, span] of sorted) {
		starts[index] = next;
		next += span.size + gap;
	}
	return starts;
}
