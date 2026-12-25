/** What an object or an area takes of one axis of a page, in points. */
export interface Span {
	readonly start: number;
	readonly length: number;
}

function endOf({ start, length }: Span): number {
	return start + length;
}

/** The spans in the order they are spaced in: the one that starts first, then the others by their middles, and the one that ends last. */
function inOrder(spans: readonly Span[]): Span[] {
	const [first, ...others] = spans.toSorted((one, other) => one.start - other.start);
	const last = others.toSorted((one, other) => endOf(one) - endOf(other)).at(-1);
	if (first === undefined || last === undefined) return [...spans];
	const between = others.filter((span) => span !== last);
	const middleOf = ({ start, length }: Span) => start + length / 2;
	between.sort((one, other) => middleOf(one) - middleOf(other));
	return [first, ...between, last];
}

/** Where each span starts once the gaps between them are the same, from edge to edge of an area or, without one, between the outermost two. One alone goes to the middle of the area. */
export function distributed(spans: readonly Span[], area?: Span): Map<Span, number> {
	const ordered = inOrder(spans);
	const [first] = ordered;
	const last = ordered.at(-1);
	if (first === undefined || last === undefined) return new Map();
	const { start, length } = area ?? { start: first.start, length: endOf(last) - first.start };
	const spare = length - ordered.reduce((total, span) => total + span.length, 0);
	if (first === last) return new Map([[first, start + spare / 2]]);
	const gap = spare / (ordered.length - 1);
	const starts = new Map<Span, number>();
	let next = start;
	for (const span of ordered) {
		starts.set(span, next);
		next += span.length + gap;
	}
	return starts;
}
