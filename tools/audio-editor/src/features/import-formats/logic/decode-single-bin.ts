import type { BandDecoding } from "./decode-partition.ts";

const BITRES = 3;

/** Decodes a band of one bin per channel: just a sign each, where the frame has a bit for it; the band below folds from the first. */
export function decodeSingleBin(
	coding: BandDecoding,
	channels: Float64Array[],
	lowbandOut: Float64Array | undefined,
): number {
	for (const x of channels) {
		let negative = false;
		if (coding.remainingBits >= 1 << BITRES) {
			negative = coding.decoder.bits(1) === 1;
			coding.remainingBits -= 1 << BITRES;
		}
		x[0] = negative ? -1 : 1;
	}
	if (lowbandOut !== undefined) lowbandOut[0] = channels[0]?.[0] ?? 0;
	return 1;
}
