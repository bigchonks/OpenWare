import type { RangeEncoder } from "./range-encoder.ts";

/**
 * Refines each band's energy with the raw bits the allocation gives it, `fineBits` per band, as
 * long as the frame has room; takes what was coded off each band's `error`.
 */
export function quantFineEnergy(
	encoder: RangeEncoder,
	error: number[],
	fineBits: readonly number[],
): void {
	fineBits.forEach((bits, band) => {
		if (bits <= 0 || encoder.tell() + bits > encoder.size * 8) return;
		const levels = 2 ** bits;
		const left = error[band] ?? 0;
		const level = Math.max(0, Math.min(levels - 1, Math.floor((left + 0.5) * levels)));
		encoder.bits(level, bits);
		error[band] = left - ((level + 0.5) / levels - 0.5);
	});
}
