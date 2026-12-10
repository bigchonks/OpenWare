import { thetaSplit } from "../../../shared/theta-split.ts";
import { thetaSteps } from "../../../shared/theta-steps.ts";
import type { RangeEncoder } from "./range-encoder.ts";

/** Encodes step `index` of `steps` with the triangular distribution, which favours an even split. */
function encodeTriangular(encoder: RangeEncoder, index: number, steps: number): void {
	const half = steps >> 1;
	const total = (half + 1) * (half + 1);
	const low = index <= half;
	const size = low ? index + 1 : steps + 1 - index;
	const start = low
		? (index * (index + 1)) >> 1
		: total - (((steps + 1 - index) * (steps + 2 - index)) >> 1);
	encoder.encode(start, start + size, total);
}

const norm = (x: Float64Array) =>
	Math.sqrt(1e-15 + x.reduce((sum, value) => sum + value * value, 0));

/** A split band: its halves, the bits for both, and the band's pulse cap, log2 of its size in eighth bits. */
export interface Split {
	lower: Float64Array;
	upper: Float64Array;
	bits: number;
	pulseCap: number;
}

/**
 * Codes the angle theta between the energies of a band's two halves, as libopus's compute_theta
 * does for a mono band without transient. Returns the angle coded, in Q14 of a quarter turn, the
 * bits it took and `delta`, how far the bits should lean to the louder half.
 */
export function computeTheta(encoder: RangeEncoder, split: Split) {
	const n = split.lower.length;
	const steps = thetaSteps(n, split.bits, split.pulseCap, false);
	const tell = encoder.tellFrac();
	let theta = 0;
	if (steps !== 1) {
		const exact = Math.atan2(norm(split.upper), norm(split.lower)) / (Math.PI / 2);
		const index = ((Math.floor(0.5 + 65536 * 16384 * exact) >> 16) * steps + 8192) >> 14;
		encodeTriangular(encoder, index, steps);
		theta = Math.floor((index * 16384) / steps);
	}
	const used = encoder.tellFrac() - tell;
	return { theta, used, delta: thetaSplit(theta, n).delta };
}
