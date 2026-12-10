import { celtMode } from "../../../shared/celt-mode.ts";
import type { Allocation } from "../../../shared/compute-allocation.ts";
import { quantPartition } from "./quant-partition.ts";
import type { RangeEncoder } from "./range-encoder.ts";

/** The most eighth bits one band may take. */
const MAX_BAND_BITS = 16383;

/** The eighth bits band `band` gets: its allocation and a share of the balance, within what is left. */
function bandBits(
	allocation: Allocation,
	band: number,
	balance: number,
	remaining: number,
): number {
	if (band >= allocation.codedBands) return 0;
	const share = Math.trunc(balance / Math.min(3, allocation.codedBands - band));
	const wanted = (allocation.pulses[band] ?? 0) + share;
	return Math.max(0, Math.min(MAX_BAND_BITS, remaining + 1, wanted));
}

/**
 * Codes the normalised shape of every band of a mono frame, `shapes` holding all 960 bins, as
 * libopus's quant_all_bands does in the encoder: each band takes its allocation plus a share of
 * what the bands below it saved or overspent, measured on the range coder.
 */
export function quantAllBands(
	encoder: RangeEncoder,
	shapes: Float64Array,
	allocation: Allocation,
	spread: number,
): void {
	const { edges, lm } = celtMode();
	const totalBits = encoder.size * 8 * 8;
	let balance = allocation.balance;
	for (let band = 0; band < edges.length - 1; band++) {
		const tell = encoder.tellFrac();
		if (band > 0) balance -= tell;
		const remainingBits = totalBits - tell - 1;
		const bits = bandBits(allocation, band, balance, remainingBits);
		const x = shapes.subarray((edges[band] ?? 0) << lm, (edges[band + 1] ?? 0) << lm);
		quantPartition({ encoder, band, spread, remainingBits }, x, bits, lm);
		balance += (allocation.pulses[band] ?? 0) + tell;
	}
}
