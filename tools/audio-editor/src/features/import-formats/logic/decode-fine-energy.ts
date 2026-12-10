import type { RangeDecoder } from "./range-decoder.ts";

/** Adds each band's fine energy, `bits[band]` raw bits per channel, to the coarse energies, as libopus's unquant_fine_energy does. */
export function decodeFineEnergy(
	decoder: RangeDecoder,
	energies: Float64Array,
	bits: readonly number[],
	channels: number,
): void {
	bits.forEach((count, band) => {
		if (count <= 0) return;
		for (let channel = 0; channel < channels; channel++) {
			const q = decoder.bits(count);
			const at = band + 21 * channel;
			energies[at] = (energies[at] ?? 0) + ((q + 0.5) * (1 << (14 - count))) / 16384 - 0.5;
		}
	});
}
