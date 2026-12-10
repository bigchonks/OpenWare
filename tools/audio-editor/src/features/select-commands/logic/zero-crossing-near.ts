/** The extra score, at the far end of the search, that makes the nearest of equally quiet samples win. */
const DISTANCE_PENALTY = 0.1;

/** True when some channel changes sign, or touches zero, between sample `i` and the next one. */
function crossesAfter(channels: readonly Float32Array[], i: number): boolean {
	return channels.some((samples) => (samples[i] ?? 0) * (samples[i + 1] ?? 0) <= 0);
}

/** The size of sample `i`, summed over the channels. */
function level(channels: readonly Float32Array[], i: number): number {
	return channels.reduce((sum, samples) => sum + Math.abs(samples[i] ?? 0), 0);
}

/**
 * The index of the quietest sample beside a zero crossing within `reach` samples of `index`, a
 * nearer one winning between equals; `index` itself when there is no crossing so near.
 */
export function zeroCrossingNear(
	channels: readonly Float32Array[],
	index: number,
	reach: number,
): number {
	const last = Math.min((channels[0]?.length ?? 0) - 1, index + reach);
	let best = { index, score: Number.POSITIVE_INFINITY };
	for (let i = Math.max(0, index - reach); i <= last; i++) {
		if (!crossesAfter(channels, i) && !crossesAfter(channels, i - 1)) continue;
		const score = level(channels, i) + (DISTANCE_PENALTY * Math.abs(i - index)) / reach;
		if (score < best.score) best = { index: i, score };
	}
	return best.index;
}
