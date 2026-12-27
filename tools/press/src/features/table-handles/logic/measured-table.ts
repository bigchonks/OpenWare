/** A stretch of a table along one axis of its page, in points: a column across it or a row down it. */
export interface Stretch {
	readonly start: number;
	readonly length: number;
}

/** Stretches one after another, each as long as told, from a place on. */
export function measuredTable(start: number, lengths: readonly number[]): Stretch[] {
	let end = start;
	return lengths.map((length) => {
		const stretch = { start: end, length };
		end += length;
		return stretch;
	});
}
