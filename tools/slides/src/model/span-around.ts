interface Span {
	readonly start: number;
	readonly size: number;
}

/** The span from the first start to the last end of `spans`, of which there is at least one. */
export function spanAround(spans: readonly Span[]): Span {
	const start = Math.min(...spans.map((span) => span.start));
	const end = Math.max(...spans.map((span) => span.start + span.size));
	return { start, size: end - start };
}
