import { nextPvqRow } from "../../../shared/next-pvq-row.ts";
import type { RangeEncoder } from "./range-encoder.ts";

/** The index of a pulse vector so far, from its last value back, and the pulses counted. */
interface Walk {
	index: number;
	count: number;
}

/** Steps the index back over one more value, `row` moving on to the dimensions that now follow it. */
function stepBack(walk: Walk, value: number, row: Float64Array): void {
	nextPvqRow(row);
	walk.index += row[walk.count] ?? 0;
	walk.count += Math.abs(value);
	if (value < 0) walk.index += row[walk.count + 1] ?? 0;
}

/**
 * Encodes a vector of `pulses` integer pulses by its index among all such vectors, as libopus's
 * encode_pulses does with icwrs: one uniformly coded number below V(n, pulses).
 */
export function encodePulses(encoder: RangeEncoder, vector: Int32Array, pulses: number): void {
	const row = Float64Array.from({ length: pulses + 2 }, (_, k) => (k > 0 ? 1 : 0));
	const [last = 0, ...before] = Array.from(vector).reverse();
	const walk = { index: last < 0 ? 1 : 0, count: Math.abs(last) };
	for (const value of before) stepBack(walk, value, row);
	const [total = 0, beyond = 0] = row.subarray(pulses, pulses + 2);
	encoder.uint(walk.index, total + beyond);
}
