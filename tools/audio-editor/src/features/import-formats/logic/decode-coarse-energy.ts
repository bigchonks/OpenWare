import { laplaceDecode } from "./laplace-decode.ts";
import type { RangeDecoder } from "./range-decoder.ts";

/**
 * The Laplace models of coarse energy by frame size (2.5 to 20 ms), inter then intra: each band's
 * frequency at 0 and decay, in 1/256 and 1/128, as libopus's e_prob_model has them.
 */
const MODELS = [
	[
		[
			72, 127, 65, 129, 66, 128, 65, 128, 64, 128, 62, 128, 64, 128, 64, 128, 92, 78, 92, 79, 92,
			78, 90, 79, 116, 41, 115, 40, 114, 40, 132, 26, 132, 26, 145, 17, 161, 12, 176, 10, 177, 11,
		],
		[
			24, 179, 48, 138, 54, 135, 54, 132, 53, 134, 56, 133, 55, 132, 55, 132, 61, 114, 70, 96, 74,
			88, 75, 88, 87, 74, 89, 66, 91, 67, 100, 59, 108, 50, 120, 40, 122, 37, 97, 43, 78, 50,
		],
	],
	[
		[
			83, 78, 84, 81, 88, 75, 86, 74, 87, 71, 90, 73, 93, 74, 93, 74, 109, 40, 114, 36, 117, 34,
			117, 34, 143, 17, 145, 18, 146, 19, 162, 12, 165, 10, 178, 7, 189, 6, 190, 8, 177, 9,
		],
		[
			23, 178, 54, 115, 63, 102, 66, 98, 69, 99, 74, 89, 71, 91, 73, 91, 78, 89, 86, 80, 92, 66, 93,
			64, 102, 59, 103, 60, 104, 60, 117, 52, 123, 44, 138, 35, 133, 31, 97, 38, 77, 45,
		],
	],
	[
		[
			61, 90, 93, 60, 105, 42, 107, 41, 110, 45, 116, 38, 113, 38, 112, 38, 124, 26, 132, 27, 136,
			19, 140, 20, 155, 14, 159, 16, 158, 18, 170, 13, 177, 10, 187, 8, 192, 6, 175, 9, 159, 10,
		],
		[
			21, 178, 59, 110, 71, 86, 75, 85, 84, 83, 91, 66, 88, 73, 87, 72, 92, 75, 98, 72, 105, 58,
			107, 54, 115, 52, 114, 55, 112, 56, 129, 51, 132, 40, 150, 33, 140, 29, 98, 35, 77, 42,
		],
	],
	[
		[
			42, 121, 96, 66, 108, 43, 111, 40, 117, 44, 123, 32, 120, 36, 119, 33, 127, 33, 134, 34, 139,
			21, 147, 23, 152, 20, 158, 25, 154, 26, 166, 21, 173, 16, 184, 13, 184, 10, 150, 13, 139, 15,
		],
		[
			22, 178, 63, 114, 74, 82, 84, 83, 92, 82, 103, 62, 96, 72, 96, 67, 101, 73, 107, 72, 113, 55,
			118, 52, 125, 52, 118, 52, 117, 55, 135, 49, 137, 39, 157, 32, 145, 29, 97, 33, 77, 40,
		],
	],
];
/** How much of the last frame's energy inter frames predict from, and how much of each coded step the next band's prediction keeps, by frame size. */
const PREDICTION = [29440, 26112, 21248, 16384].map((q) => q / 32768);
const BETA = [30147, 22282, 12124, 6554].map((q) => q / 32768);
const BETA_INTRA = 4915 / 32768;
/** The inverse cumulative table of 0, -1 and 1 for when few bits are left. */
const SMALL_ENERGY_ICDF = [2, 1, 0];

/** One band's coded step: Laplace-coded while 15 bits are left, then with fewer and fewer bits. */
function step(decoder: RangeDecoder, model: readonly number[], band: number): number {
	const left = decoder.size * 8 - decoder.tell();
	const at = 2 * Math.min(band, 20);
	if (left >= 15) return laplaceDecode(decoder, (model[at] ?? 0) << 7, (model[at + 1] ?? 0) << 6);
	if (left >= 2) {
		const symbol = decoder.icdf(SMALL_ENERGY_ICDF, 2);
		return (symbol >> 1) ^ -(symbol & 1);
	}
	return left >= 1 ? -Number(decoder.bitLogp(1)) : -1;
}

/** What coarse energy decoding needs to know of the frame: its size, whether it is intra-coded, its channels and bands. */
export interface CoarseFrame {
	lm: number;
	intra: boolean;
	channels: number;
	end: number;
}

/** How a frame predicts its energies: its Laplace model, the share of the last frame's energy, and of each coded step the next band keeps. */
function predictionOf(frame: CoarseFrame): {
	model: readonly number[];
	last: number;
	beta: number;
} {
	const kind = frame.intra ? 1 : 0;
	const model = MODELS[frame.lm]?.[kind] ?? [];
	if (frame.intra) return { model, last: 0, beta: BETA_INTRA };
	return { model, last: PREDICTION[frame.lm] ?? 0, beta: BETA[frame.lm] ?? 0 };
}

/**
 * Decodes each band's coarse energy, in whole steps of 6 dB, into `energies` (21 per channel), as
 * libopus's unquant_coarse_energy does: predicted from the last frame unless intra-coded, and from
 * the band below.
 */
export function decodeCoarseEnergy(
	decoder: RangeDecoder,
	energies: Float64Array,
	frame: CoarseFrame,
): void {
	const prediction = predictionOf(frame);
	const previous = [0, 0];
	for (let band = 0; band < frame.end; band++) {
		for (let channel = 0; channel < frame.channels; channel++) {
			const q = step(decoder, prediction.model, band);
			const at = band + 21 * channel;
			const before = previous[channel] ?? 0;
			energies[at] = prediction.last * Math.max(-9, energies[at] ?? 0) + before + q;
			previous[channel] = before + q - prediction.beta * q;
		}
	}
}
