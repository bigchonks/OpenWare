import { nextPvqRow } from "../../../shared/next-pvq-row.ts";
import type { RangeDecoder } from "./range-decoder.ts";

/** The most dimensions and pulses whose counts are kept once worked out; larger requests are worked out each time. */
const KEPT_DIMENSIONS = 256;
const KEPT_PULSES = 256;
let kept: Float64Array[] | undefined;

/** U(m, k) for every m from 1 to `n` and k up to `pulses` + 1, by m. */
function pvqTable(n: number, pulses: number): Float64Array[] {
	const row = Float64Array.from({ length: pulses + 2 }, (_, k) => (k > 0 ? 1 : 0));
	const rows = [new Float64Array(pulses + 2), row.slice()];
	for (let m = 2; m <= n; m++) {
		nextPvqRow(row);
		rows.push(row.slice());
	}
	return rows;
}

/** The counts for `n` dimensions and `pulses` pulses: from the table kept for every vector CELT codes, else worked out now. */
function countsFor(n: number, pulses: number): Float64Array[] {
	if (n > KEPT_DIMENSIONS || pulses + 2 > KEPT_PULSES) return pvqTable(n, pulses);
	kept ??= pvqTable(KEPT_DIMENSIONS, KEPT_PULSES - 2);
	return kept;
}

/** What is left of a pulse vector's index, and of its pulses, as its values are taken from the front. */
interface Rest {
	index: number;
	pulses: number;
}

/**
 * The next value of the vector from its index, `row` holding U(m, k) for the m dimensions left:
 * past U(m, k + 1) the value is negative, and the pulses after it are the most whose U(m, ·) the index reaches.
 */
function nextValue(row: Float64Array, rest: Rest): number {
	const k = rest.pulses;
	const negative = rest.index >= (row[k + 1] ?? 0);
	if (negative) rest.index -= row[k + 1] ?? 0;
	let after = k;
	while (after > 0 && (row[after] ?? 0) > rest.index) after--;
	rest.index -= row[after] ?? 0;
	rest.pulses = after;
	return negative ? after - k : k - after;
}

/**
 * The vector of `pulses` integer pulses in `n` dimensions whose index decodes as one uniformly
 * coded number below V(n, pulses) = U(n, pulses) + U(n, pulses + 1), the inverse of encodePulses,
 * as libopus's cwrsi finds it.
 */
export function decodePulses(decoder: RangeDecoder, n: number, pulses: number): Int32Array {
	const rows = countsFor(n, pulses);
	const total = (rows[n]?.[pulses] ?? 0) + (rows[n]?.[pulses + 1] ?? 0);
	const rest = { index: decoder.uint(total), pulses };
	return Int32Array.from({ length: n }, (_, i) => nextValue(rows[n - i] as Float64Array, rest));
}
