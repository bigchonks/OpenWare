import { expRotation } from "../../../shared/exp-rotation.ts";
import { leafPulses } from "../../../shared/leaf-pulses.ts";
import { pulseCache } from "../../../shared/pulse-cache.ts";
import { decodePulses } from "./decode-pulses.ts";
import { decodeTheta } from "./decode-theta.ts";
import type { RangeDecoder } from "./range-decoder.ts";

const BITRES = 3;
/** The least eighth bits a half must save before the other half gets them. */
const REBALANCE_MARGIN = 3 << BITRES;
/** The level of the noise added to a folded band, about 48 dB below the band. */
const FOLD_NOISE = 1 / 256;

/** What decoding a band shares across its parts: the decoder, the band and its settings, the frame's bits left and the noise seed. */
export interface BandDecoding {
	decoder: RangeDecoder;
	band: number;
	spread: number;
	intensity: number;
	/** The band's change of time-frequency resolution. */
	tfChange: number;
	/** The eighth bits the frame has left, which each coded part takes from. */
	remainingBits: number;
	seed: number;
	/** Whether a stereo band's side may be inverted, which a decoder downmixing to mono turns off. */
	invertible: boolean;
}

/** A part of a band to decode: its bits and short blocks, the folded band below it, its size, gain and which blocks may be filled. */
export interface Part {
	bits: number;
	blocks: number;
	lowband: Float64Array | undefined;
	lm: number;
	gain: number;
	fill: number;
}

/** The next value of libopus's linear congruential noise generator. */
const nextSeed = (seed: number) => (Math.imul(1664525, seed) + 1013904223) >>> 0;

/** Scales `x` to the norm `gain`. */
function renormalise(x: Float64Array, gain: number): void {
	const energy = x.reduce((sum, value) => sum + value * value, 1e-15);
	const scale = gain / Math.sqrt(energy);
	for (let i = 0; i < x.length; i++) x[i] = (x[i] ?? 0) * scale;
}

/** The short blocks of `x` that hold a pulse, one bit each. */
function collapseMask(pulses: Int32Array, blocks: number): number {
	if (blocks <= 1) return 1;
	const size = pulses.length / blocks;
	let mask = 0;
	for (let block = 0; block < blocks; block++) {
		if (pulses.subarray(block * size, (block + 1) * size).some((value) => value !== 0))
			mask |= 1 << block;
	}
	return mask;
}

/** Decodes `pulses` pulses into `x`, scaled to `gain` and spread back, as libopus's alg_unquant does. */
function decodeVector(coding: BandDecoding, x: Float64Array, pulses: number, part: Part): number {
	const vector = decodePulses(coding.decoder, x.length, pulses);
	const energy = vector.reduce((sum, value) => sum + value * value, 0);
	const scale = part.gain / Math.sqrt(energy);
	vector.forEach((value, i) => {
		x[i] = value * scale;
	});
	expRotation(x, { pulses, spread: coding.spread, blocks: part.blocks, direction: -1 });
	return collapseMask(vector, part.blocks);
}

/** Fills a part that got no pulses: noise when there is nothing to fold, else the band below with a little noise. */
function fillPart(coding: BandDecoding, x: Float64Array, part: Part): number {
	const mask = (1 << part.blocks) - 1;
	const fill = part.fill & mask;
	if (fill === 0) {
		x.fill(0);
		return 0;
	}
	for (let j = 0; j < x.length; j++) {
		coding.seed = nextSeed(coding.seed);
		const noise = coding.seed & 0x8000 ? FOLD_NOISE : -FOLD_NOISE;
		x[j] = part.lowband === undefined ? (coding.seed | 0) >> 20 : (part.lowband[j] ?? 0) + noise;
	}
	renormalise(x, part.gain);
	return part.lowband === undefined ? mask : fill;
}

/** Decodes a part as one vector: as many pulses as its bits buy and the frame can pay for. */
function decodeLeaf(coding: BandDecoding, x: Float64Array, part: Part): number {
	const { pulses, cost } = leafPulses(coding.band, part.lm, part.bits, coding.remainingBits);
	coding.remainingBits -= cost;
	return pulses === 0 ? fillPart(coding, x, part) : decodeVector(coding, x, pulses, part);
}

/** The halves' share of the bits after the angle took its own, leaning towards the louder half; split short blocks lean by masking. */
function halfBits(
	part: Part,
	theta: { theta: number; delta: number; bits: number; n: number },
): number {
	let delta = theta.delta;
	if (part.blocks > 1 && (theta.theta & 0x3fff) !== 0) {
		if (theta.theta > 8192) delta -= delta >> (4 - (part.lm - 1));
		else delta = Math.min(0, delta + ((theta.n << BITRES) >> (5 - (part.lm - 1))));
	}
	return Math.max(0, Math.min(theta.bits, Math.trunc((theta.bits - delta) / 2)));
}

/** Splits a part in halves, decodes the angle between them, then each half, the one with more bits first, passing on what it saved. */
function decodeSplit(coding: BandDecoding, x: Float64Array, part: Part): number {
	const n = x.length >> 1;
	const [first, second] = [x.subarray(0, n), x.subarray(n)];
	const blocks = (part.blocks + 1) >> 1;
	const fill = part.blocks === 1 ? (part.fill & 1) | (part.fill << 1) : part.fill;
	const request = {
		n,
		bits: part.bits,
		blocks,
		blocksBefore: part.blocks,
		lm: part.lm - 1,
		stereo: false,
		fill,
	};
	const theta = decodeTheta(coding, request);
	const bits = part.bits - theta.used;
	const midBits = halfBits(part, { theta: theta.theta, delta: theta.delta, bits, n });
	coding.remainingBits -= theta.used;
	const halves = [
		{
			x: first,
			bits: midBits,
			lowband: part.lowband,
			gain: (part.gain * theta.mid) / 32768,
			fill: theta.fill,
			shift: 0,
			silent: 0,
		},
		{
			x: second,
			bits: bits - midBits,
			lowband: part.lowband?.subarray(n),
			gain: (part.gain * theta.side) / 32768,
			fill: theta.fill >> blocks,
			shift: part.blocks >> 1,
			silent: 16384,
		},
	];
	const order = midBits >= bits - midBits ? halves : [halves[1], halves[0]];
	let mask = 0;
	let saved = 0;
	order.forEach((half, i) => {
		if (half === undefined) return;
		const before = coding.remainingBits;
		const extra =
			i === 1 && saved > REBALANCE_MARGIN && theta.theta !== (order[0]?.silent ?? 0)
				? saved - REBALANCE_MARGIN
				: 0;
		const next = {
			bits: half.bits + extra,
			blocks,
			lowband: half.lowband,
			lm: part.lm - 1,
			gain: half.gain,
			fill: half.fill,
		};
		mask |= decodePartition(coding, half.x, next) << half.shift;
		saved = half.bits - (before - coding.remainingBits);
	});
	return mask;
}

/**
 * Decodes a band's shape, or a part of it, as the decoder side of libopus's quant_partition does:
 * a part with more bits than one vector can take is split in halves around a decoded angle;
 * returns which short blocks hold pulses.
 */
export function decodePartition(coding: BandDecoding, x: Float64Array, part: Part): number {
	const row = pulseCache(coding.band, part.lm);
	const splits = part.lm !== -1 && part.bits > (row[row[0] ?? 0] ?? 0) + 12 && x.length > 2;
	return splits ? decodeSplit(coding, x, part) : decodeLeaf(coding, x, part);
}
