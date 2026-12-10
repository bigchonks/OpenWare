/** `values` read at the fractional index `at`, between its two nearest entries; 0 past its end. */
export function valueBetween(values: Float64Array, at: number): number {
	const below = Math.floor(at);
	const [low = 0, high = 0] = [values[below], values[below + 1]];
	return low + (high - low) * (at - below);
}
