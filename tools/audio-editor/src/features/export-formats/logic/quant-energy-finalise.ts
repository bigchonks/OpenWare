import type { RangeEncoder } from "./range-encoder.ts";

/** The most fine energy bits a band takes. */
const MAX_FINE_BITS = 8;

/** The bands that may take one more bit in a pass of `priority`, lowest first. */
function bandsOf(fineBits: readonly number[], priorities: readonly number[], priority: number) {
	return fineBits.flatMap((bits, band) =>
		bits < MAX_FINE_BITS && priorities[band] === priority ? [band] : [],
	);
}

/**
 * Spends the bits left at the end of the frame, `bitsLeft`, on one more bit of energy per band:
 * first the bands of priority 0, then those of priority 1, each with the sign of what is left of its `error`.
 */
export function quantEnergyFinalise(
	encoder: RangeEncoder,
	error: readonly number[],
	fine: { bits: readonly number[]; priorities: readonly number[] },
	bitsLeft: number,
): void {
	const bands = [
		...bandsOf(fine.bits, fine.priorities, 0),
		...bandsOf(fine.bits, fine.priorities, 1),
	];
	for (const band of bands.slice(0, Math.max(0, bitsLeft))) {
		encoder.bits((error[band] ?? 0) < 0 ? 0 : 1, 1);
	}
}
