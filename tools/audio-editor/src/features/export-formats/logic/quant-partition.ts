import { celtMode } from "../../../shared/celt-mode.ts";
import { expRotation } from "../../../shared/exp-rotation.ts";
import { leafPulses } from "../../../shared/leaf-pulses.ts";
import { pulseCache } from "../../../shared/pulse-cache.ts";
import { computeTheta } from "./compute-theta.ts";
import { encodePulses } from "./encode-pulses.ts";
import { pvqSearch } from "./pvq-search.ts";
import type { RangeEncoder } from "./range-encoder.ts";

const BITRES = 3;
/** The least eighth bits a half must save before the other half gets them. */
const REBALANCE_MARGIN = 3 << BITRES;

/** What coding a band shares across its halves: the encoder, the band, the spreading and the frame's bits left. */
export interface BandCoding {
	encoder: RangeEncoder;
	band: number;
	spread: number;
	/** The eighth bits the frame has left, which each coded part takes from. */
	remainingBits: number;
}

/** Codes a part of a band whole: as many pulses as its bits buy, and as the frame can still pay for. */
function quantLeaf(coding: BandCoding, x: Float64Array, bits: number, lm: number): void {
	const { pulses, cost } = leafPulses(coding.band, lm, bits, coding.remainingBits);
	coding.remainingBits -= cost;
	if (pulses === 0) return;
	expRotation(x, { pulses, spread: coding.spread, blocks: 1, direction: 1 });
	encodePulses(coding.encoder, pvqSearch(x, pulses), pulses);
}

/** Whether a part with `bits` is worth splitting: it has more bits than one coded vector can take. */
function splits(coding: BandCoding, x: Float64Array, bits: number, lm: number): boolean {
	if (lm === -1 || x.length <= 2) return false;
	const row = pulseCache(coding.band, lm);
	return bits > (row[row[0] ?? 0] ?? 0) + 12;
}

/**
 * Codes a band's shape, or a part of it, with `bits` eighth bits, as libopus's quant_partition
 * does in the encoder: a part with more bits than one vector can take splits in halves, the angle
 * between their energies is coded, and each half is coded in turn, the louder first, with what the
 * first saves passed on to the second.
 */
export function quantPartition(
	coding: BandCoding,
	x: Float64Array,
	bits: number,
	lm: number,
): void {
	if (!splits(coding, x, bits, lm)) {
		quantLeaf(coding, x, bits, lm);
		return;
	}
	const half = x.length >> 1;
	const [lower, upper] = [x.subarray(0, half), x.subarray(half)];
	const pulseCap = (celtMode().logN[coding.band] ?? 0) + (lm - 1) * (1 << BITRES);
	const theta = computeTheta(coding.encoder, { lower, upper, bits, pulseCap });
	const rest = bits - theta.used;
	const lowerBits = Math.max(0, Math.min(rest, Math.trunc((rest - theta.delta) / 2)));
	coding.remainingBits -= theta.used;
	const lowerFirst = lowerBits >= rest - lowerBits;
	const parts = lowerFirst
		? { first: lower, second: upper, firstBits: lowerBits, silent: 0 }
		: { first: upper, second: lower, firstBits: rest - lowerBits, silent: 16384 };
	const before = coding.remainingBits;
	quantPartition(coding, parts.first, parts.firstBits, lm - 1);
	const saved = parts.firstBits - (before - coding.remainingBits);
	const bonus =
		saved > REBALANCE_MARGIN && theta.theta !== parts.silent ? saved - REBALANCE_MARGIN : 0;
	quantPartition(coding, parts.second, rest - parts.firstBits + bonus, lm - 1);
}
