import { laplaceEncode } from "./laplace-encode.ts";
import type { RangeEncoder } from "./range-encoder.ts";

/** The Laplace model of intra-coded energy for 20 ms frames: each band's frequency at 0 and decay, in 1/256 and 1/128. */
const INTRA_MODEL = [
	22, 178, 63, 114, 74, 82, 84, 83, 92, 82, 103, 62, 96, 72, 96, 67, 101, 73, 107, 72, 113, 55, 118,
	52, 125, 52, 118, 52, 117, 55, 135, 49, 137, 39, 157, 32, 145, 29, 97, 33, 77, 40,
];
/** The inverse cumulative table of -1, 0 and 1 for when few bits are left. */
const SMALL_ENERGY_ICDF = [2, 1, 0];
/** How much of each coded step the prediction of the next band keeps, in intra frames. */
const BETA_INTRA = 4915 / 32768;

/** `step` limited so that the bands still to code keep the bits they need, as libopus does. */
function limited(step: number, bitsLeft: number): number {
	if (bitsLeft >= 30) return step;
	const capped = bitsLeft < 24 ? Math.min(1, step) : step;
	return bitsLeft < 16 ? Math.max(-1, capped) : capped;
}

/** Codes `step` with the Laplace model, or with fewer bits as the budget runs out; returns the step coded. */
function codeStep(encoder: RangeEncoder, step: number, band: number, budget: number): number {
	const left = budget - encoder.tell();
	if (left >= 15) {
		const zero = (INTRA_MODEL[2 * band] ?? 0) << 7;
		const decay = (INTRA_MODEL[2 * band + 1] ?? 0) << 6;
		return laplaceEncode(encoder, step, { zero, decay });
	}
	if (left >= 2) {
		const small = Math.max(-1, Math.min(step, 1));
		encoder.icdf((2 * small) ^ -(small < 0 ? 1 : 0), SMALL_ENERGY_ICDF, 2);
		return small;
	}
	if (left >= 1) {
		const small = Math.min(0, step);
		encoder.bitLogp(small !== 0, 1);
		return small;
	}
	return -1;
}

/**
 * Codes each band's log2 energy, relative to its mean, in whole steps predicted from the bands
 * below it only (an intra frame), within `budget` bits. Returns what is left to code of each band's
 * energy, from -0.5 to 0.5 where a whole step was coded, which fine energy refines.
 */
export function quantCoarseEnergy(
	encoder: RangeEncoder,
	energies: readonly number[],
	budget: number,
): number[] {
	const error: number[] = [];
	if (encoder.tell() + 3 <= budget) encoder.bitLogp(true, 3);
	let prediction = 0;
	energies.forEach((energy, band) => {
		const difference = energy - prediction;
		const bitsLeft = budget - encoder.tell() - 3 * (energies.length - band);
		const wanted =
			band === 0 ? Math.floor(0.5 + difference) : limited(Math.floor(0.5 + difference), bitsLeft);
		const step = codeStep(encoder, wanted, band, budget);
		error.push(difference - step);
		prediction += step - BETA_INTRA * step;
	});
	return error;
}
