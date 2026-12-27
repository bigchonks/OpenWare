/** How far a part has come, from 0 to 1, that starts late. `delay` is from 0 for the first part to 1 for the last, and `spread` how long the last waits, in lengths of what a part takes. */
export function delayedShare(share: number, delay: number, spread: number): number {
	return Math.min(1, Math.max(0, share * (1 + spread) - delay * spread));
}
