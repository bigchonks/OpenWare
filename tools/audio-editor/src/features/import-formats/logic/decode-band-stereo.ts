import { type BandRequest, decodeBand } from "./decode-band.ts";
import type { BandDecoding } from "./decode-partition.ts";
import { decodeSingleBin } from "./decode-single-bin.ts";
import { decodeTheta, type Theta } from "./decode-theta.ts";

const BITRES = 3;
/** The least eighth bits a channel must save before the other gets them. */
const REBALANCE_MARGIN = 3 << BITRES;

/** A stereo band's two channels: mid then left in `x`, side then right in `y`. */
interface Pair {
	x: Float64Array;
	y: Float64Array;
}

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** The sum of the products of `a` and `b`. */
function dot(a: Float64Array, b: Float64Array): number {
	let sum = 0;
	for (let j = 0; j < a.length; j++) sum += valueAt(a, j) * valueAt(b, j);
	return sum;
}

/**
 * Turns the decoded mid `x` (unit norm) and side `y` (already scaled) into left and right, each
 * normalised, as libopus's stereo_merge does; when either is all but silent, both take the mid.
 */
function stereoMerge({ x, y }: Pair, mid: number): void {
	const cross = mid * dot(y, x);
	const side = dot(y, y);
	const left = mid * mid + side - 2 * cross;
	const right = mid * mid + side + 2 * cross;
	if (right < 6e-4 || left < 6e-4) {
		y.set(x);
		return;
	}
	const [leftGain, rightGain] = [1 / Math.sqrt(left), 1 / Math.sqrt(right)];
	for (let j = 0; j < x.length; j++) {
		const [l, r] = [mid * valueAt(x, j), valueAt(y, j)];
		x[j] = leftGain * (l - r);
		y[j] = rightGain * (l + r);
	}
}

/** Mixes a two-bin band's mid and side, each scaled by its gain, into left and right. */
function mixTwoBins({ x, y }: Pair, theta: Theta): void {
	const [mid, side] = [theta.mid / 32768, theta.side / 32768];
	for (const j of [0, 1]) {
		const [m, s] = [mid * valueAt(x, j), side * valueAt(y, j)];
		[x[j], y[j]] = [m - s, m + s];
	}
}

/** A band of two bins: the louder channel decoded as a band, the other its rotation by a quarter turn with a decoded sign, then mid and side mixed. */
function decodeTwoBins(
	coding: BandDecoding,
	pair: Pair,
	request: BandRequest,
	theta: Theta,
): number {
	const sideBits = theta.theta !== 0 && theta.theta !== 16384 ? 1 << BITRES : 0;
	coding.remainingBits -= theta.used + sideBits;
	const [first, second] = theta.theta > 8192 ? [pair.y, pair.x] : [pair.x, pair.y];
	const sign = sideBits > 0 && coding.decoder.bits(1) === 1 ? -1 : 1;
	const mask = decodeBand(coding, first, {
		...request,
		bits: request.bits - theta.used - sideBits,
		gain: 1,
	});
	second[0] = -sign * valueAt(first, 1);
	second[1] = sign * valueAt(first, 0);
	mixTwoBins(pair, theta);
	return mask;
}

/** One channel of a mid/side split: its values, its request without the bits, its bits, and the angle at which it is silent. */
interface Channel {
	x: Float64Array;
	request: BandRequest;
	bits: number;
	silent: number;
}

/** Decodes the channels in order, the second taking what the first saved beyond the margin unless the first is silent; returns their collapse masks. */
function decodeInOrder(coding: BandDecoding, order: Channel[], theta: number): number {
	let mask = 0;
	let saved = 0;
	order.forEach((channel, i) => {
		const before = coding.remainingBits;
		const passes = i === 1 && saved > REBALANCE_MARGIN && theta !== order[0]?.silent;
		const bits = channel.bits + (passes ? saved - REBALANCE_MARGIN : 0);
		mask |= decodeBand(coding, channel.x, { ...channel.request, bits });
		saved = channel.bits - (before - coding.remainingBits);
	});
	return mask;
}

/** A band of more bins: mid and side decoded as bands, the one with more bits first, passing on what it saved; the side never folds. */
function decodeMidSide(
	coding: BandDecoding,
	pair: Pair,
	request: BandRequest,
	theta: Theta,
): number {
	const bits = request.bits - theta.used;
	const midBits = Math.max(0, Math.min(bits, Math.trunc((bits - theta.delta) / 2)));
	coding.remainingBits -= theta.used;
	const mid = {
		x: pair.x,
		request: { ...request, gain: 1, fill: theta.fill },
		bits: midBits,
		silent: 0,
	};
	const sideRequest = {
		...request,
		lowband: undefined,
		lowbandOut: undefined,
		gain: theta.side / 32768,
		fill: theta.fill >> request.blocks,
	};
	const side = { x: pair.y, request: sideRequest, bits: bits - midBits, silent: 16384 };
	const mask = decodeInOrder(
		coding,
		midBits >= bits - midBits ? [mid, side] : [side, mid],
		theta.theta,
	);
	stereoMerge(pair, theta.mid / 32768);
	return mask;
}

/**
 * Decodes a stereo band's two channels as the decoder side of libopus's quant_band_stereo does:
 * the angle between mid and side, then both, merged into left and right, the right inverted when
 * the frame says so.
 */
export function decodeBandStereo(
	coding: BandDecoding,
	[x, y]: Float64Array[],
	request: BandRequest,
): number {
	if (x === undefined || y === undefined) return 0;
	if (x.length === 1) return decodeSingleBin(coding, [x, y], request.lowbandOut);
	const { bits, blocks, lm, fill } = request;
	const theta = decodeTheta(coding, {
		n: x.length,
		bits,
		blocks,
		blocksBefore: blocks,
		lm,
		stereo: true,
		fill,
	});
	const decode = x.length === 2 ? decodeTwoBins : decodeMidSide;
	const mask = decode(coding, { x, y }, request, theta);
	if (theta.inverted)
		y.forEach((value, j) => {
			y[j] = -value;
		});
	return mask;
}
