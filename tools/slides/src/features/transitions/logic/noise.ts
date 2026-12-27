/** A number from 0 to 1 that looks random, but is always the same one for the same `seed`. */
export function noise(seed: number): number {
	const value = Math.sin((seed + 1) * 12.9898) * 43_758.5453;
	return value - Math.floor(value);
}
