export interface WeightShare {
	hotkey: string;
	worth: number;
	share: number;
}

/** The miners with merged work, the one with the largest weight first. One that is banned has none. */
export function weightShares(
	worth: Record<string, number>,
	weights: Record<string, number>,
): WeightShare[] {
	return Object.entries(worth)
		.map(([hotkey, value]) => ({ hotkey, worth: value, share: weights[hotkey] ?? 0 }))
		.sort((a, b) => b.share - a.share || a.hotkey.localeCompare(b.hotkey));
}
