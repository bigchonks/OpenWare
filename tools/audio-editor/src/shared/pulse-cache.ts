import { celtMode } from "./celt-mode.ts";

const rows = new Map<number, readonly number[]>();

/**
 * The pulse cache row of `band` split down to `lm`: its highest pseudo-pulse count, then the
 * eighth bits, less one, that each count of pulses costs.
 */
export function pulseCache(band: number, lm: number): readonly number[] {
	const mode = celtMode();
	const index = (lm + 1) * (mode.edges.length - 1) + band;
	const known = rows.get(index);
	if (known !== undefined) return known;
	const start = mode.cacheIndex[index] ?? 0;
	const row = mode.cacheBits.slice(start, start + (mode.cacheBits[start] ?? 0) + 1);
	rows.set(index, row);
	return row;
}
