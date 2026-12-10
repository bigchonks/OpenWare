import type { RangeDecoder } from "./range-decoder.ts";

const MAX_FINE_BITS = 8;

/** The fine energy bits of each band, and which bands take a final bit first. */
export interface FineBits {
	bits: readonly number[];
	priorities: readonly number[];
}

/** Adds a final fine energy bit to the energy at `at`, which has `count` fine bits: half a step up or down. */
function addHalfStep(
	decoder: RangeDecoder,
	energies: Float64Array,
	at: number,
	count: number,
): void {
	const q = decoder.bits(1);
	energies[at] = (energies[at] ?? 0) + ((q - 0.5) * (1 << (14 - count - 1))) / 16384;
}

/**
 * Spends the bits left at the end of the frame on one more fine energy bit per channel for each
 * band that can take one, priority 0 first, as libopus's unquant_energy_finalise does.
 */
export function decodeFinalEnergy(
	decoder: RangeDecoder,
	energies: Float64Array,
	fine: FineBits,
	[left = 0, channels = 1]: number[],
): void {
	const takers = [0, 1].flatMap((priority) =>
		fine.bits.flatMap((count, band) =>
			count < MAX_FINE_BITS && fine.priorities[band] === priority ? [band] : [],
		),
	);
	const affordable = takers.slice(0, Math.floor(left / channels));
	for (const band of affordable) {
		for (let channel = 0; channel < channels; channel++)
			addHalfStep(decoder, energies, band + 21 * channel, fine.bits[band] ?? 0);
	}
}
