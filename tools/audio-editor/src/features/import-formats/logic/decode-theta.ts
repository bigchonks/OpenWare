import { celtMode } from "../../../shared/celt-mode.ts";
import { type ThetaSplit, thetaSplit } from "../../../shared/theta-split.ts";
import { thetaSteps } from "../../../shared/theta-steps.ts";
import type { RangeDecoder } from "./range-decoder.ts";

const BITRES = 3;

/** What decoding an angle reads of the band's coding: the decoder, the band, the intensity band, the frame's bits left, and whether a side may be inverted. */
interface ThetaCoding {
	decoder: RangeDecoder;
	band: number;
	intensity: number;
	remainingBits: number;
	invertible: boolean;
}

/** A split to decode the angle of: halves of `n` values, or a stereo band's channels, with `bits` and the blocks before and after splitting. */
export interface ThetaRequest {
	n: number;
	bits: number;
	blocks: number;
	blocksBefore: number;
	lm: number;
	stereo: boolean;
	fill: number;
}

/** The decoded angle in Q14 of a quarter turn, its split, the bits it took, the fill left, and whether a stereo side is inverted. */
export interface Theta extends ThetaSplit {
	theta: number;
	used: number;
	fill: number;
	inverted: boolean;
}

/** A step of a stereo band of more than two bins: steps up to half are three times as likely as those above. */
function stepPdf(decoder: RangeDecoder, steps: number): number {
	const [p0, x0] = [3, steps >> 1];
	const total = p0 * (x0 + 1) + x0;
	const target = decoder.decode(total);
	const x = target < (x0 + 1) * p0 ? Math.floor(target / p0) : x0 + 1 + (target - (x0 + 1) * p0);
	const low = x <= x0 ? p0 * x : x - 1 - x0 + (x0 + 1) * p0;
	const high = x <= x0 ? p0 * (x + 1) : x - x0 + (x0 + 1) * p0;
	decoder.update(low, high, total);
	return x;
}

/** A step of the triangular distribution, which favours an even split. */
function triangularPdf(decoder: RangeDecoder, steps: number): number {
	const half = steps >> 1;
	const total = (half + 1) * (half + 1);
	const target = decoder.decode(total);
	const lower = target < (half * (half + 1)) >> 1;
	const theta = lower
		? (Math.floor(Math.sqrt(8 * target + 1)) - 1) >> 1
		: (2 * (steps + 1) - Math.floor(Math.sqrt(8 * (total - target - 1) + 1))) >> 1;
	const size = lower ? theta + 1 : steps + 1 - theta;
	const low = lower
		? (theta * (theta + 1)) >> 1
		: total - (((steps + 1 - theta) * (steps + 2 - theta)) >> 1);
	decoder.update(low, low + size, total);
	return theta;
}

/** The angle coded with `steps` steps: by the step pdf for stereo, uniformly for split blocks, else triangularly. */
function decodeSteps(decoder: RangeDecoder, request: ThetaRequest, steps: number): number {
	if (request.stereo && request.n > 2) return stepPdf(decoder, steps);
	if (request.blocksBefore > 1 || request.stereo) return decoder.uint(steps + 1);
	return triangularPdf(decoder, steps);
}

/** The fill left for the halves: an angle of 0 leaves the second half nothing to fold, of a quarter turn the first. */
function fillAfter(theta: number, request: ThetaRequest): number {
	const mask = (1 << request.blocks) - 1;
	if (theta === 0) return request.fill & mask;
	if (theta === 16384) return request.fill & (mask << request.blocks);
	return request.fill;
}

/**
 * Decodes the angle between a split's halves, or between a stereo band's mid and side, as the
 * decoder side of libopus's compute_theta does; a stereo band at or above the intensity band has
 * none, only a flag that inverts its side.
 */
export function decodeTheta(coding: ThetaCoding, request: ThetaRequest): Theta {
	const { decoder } = coding;
	const pulseCap = (celtMode().logN[coding.band] ?? 0) + request.lm * (1 << BITRES);
	const intensityBand = request.stereo && coding.band >= coding.intensity;
	const steps = intensityBand ? 1 : thetaSteps(request.n, request.bits, pulseCap, request.stereo);
	const tell = decoder.tellFrac();
	let theta = 0;
	let inverted = false;
	if (steps !== 1) theta = Math.floor((decodeSteps(decoder, request, steps) * 16384) / steps);
	else if (request.stereo && request.bits > 2 << BITRES && coding.remainingBits > 2 << BITRES) {
		inverted = decoder.bitLogp(2) && coding.invertible;
	}
	const used = decoder.tellFrac() - tell;
	return {
		...thetaSplit(theta, request.n),
		theta,
		used,
		fill: fillAfter(theta, request),
		inverted,
	};
}
