import { bandCaps } from "../../../shared/band-caps.ts";
import { celtMode } from "../../../shared/celt-mode.ts";
import { type AllocationCoder, computeAllocation } from "../../../shared/compute-allocation.ts";
import { mdctForward } from "./mdct-forward.ts";
import { quantAllBands } from "./quant-all-bands.ts";
import { quantCoarseEnergy } from "./quant-coarse-energy.ts";
import { quantEnergyFinalise } from "./quant-energy-finalise.ts";
import { quantFineEnergy } from "./quant-fine-energy.ts";
import { type RangeEncoder, rangeEncoder } from "./range-encoder.ts";

const BITRES = 3;
/** The pre-emphasis filter's coefficient, as libopus has it in Q15. */
const PRE_EMPHASIS = 0.8500061035;
/** CELT works on samples scaled to 16-bit integers. */
const SIGNAL_SCALE = 32768;
/** The normal spreading of band shapes, and the inverse cumulative table it is coded with. */
const SPREAD_NORMAL = 2;
const SPREAD_ICDF = [25, 23, 2, 0];
/** The neutral allocation trim, and its inverse cumulative table. */
const TRIM_NEUTRAL = 5;
const TRIM_ICDF = [126, 124, 119, 109, 87, 41, 19, 9, 4, 2, 0];

/** What a channel's encoder carries from one frame to the next. */
export interface CeltState {
	/** The last pre-emphasised samples of the previous frame, which this frame's window overlaps. */
	overlap: Float64Array;
	/** The pre-emphasis filter's memory. */
	emphasis: number;
	/** The bands coded in the previous frame, which keeps the coded bandwidth from flickering. */
	codedBands: number;
}

/** The frame's samples after the overlap, pre-emphasised and scaled, the overlap kept for the next frame. */
function emphasised(state: CeltState, pcm: Float32Array): Float64Array {
	const { frame, overlap } = celtMode();
	const input = new Float64Array(frame + overlap);
	input.set(state.overlap, 0);
	for (let i = 0; i < frame; i++) {
		const x = (pcm[i] ?? 0) * SIGNAL_SCALE;
		input[overlap + i] = x - state.emphasis;
		state.emphasis = PRE_EMPHASIS * x;
	}
	state.overlap = input.slice(frame, frame + overlap);
	return input;
}

/** Each band's log2 energy relative to its mean, and the coefficients with each band scaled to unit energy. */
function bandShapes(coefficients: Float64Array) {
	const { edges, lm, means } = celtMode();
	const shapes = new Float64Array(coefficients.length);
	const energies = means.map((mean, band) => {
		const [from, to] = [(edges[band] ?? 0) << lm, (edges[band + 1] ?? 0) << lm];
		let sum = 1e-27;
		for (let j = from; j < to; j++) sum += (coefficients[j] ?? 0) ** 2;
		const energy = Math.sqrt(sum);
		for (let j = from; j < to; j++) shapes[j] = (coefficients[j] ?? 0) / (1e-27 + energy);
		return Math.log2(energy) - mean;
	});
	return { energies, shapes };
}

/** Codes the frame flags, each where the frame has room: not silent, no post-filter, no transient. */
function encodeFlags(encoder: RangeEncoder, totalBits: number): void {
	if (encoder.tell() === 1) encoder.bitLogp(false, 15);
	if (encoder.tell() + 16 <= totalBits) encoder.bitLogp(false, 1);
	if (encoder.tell() + 3 <= totalBits) encoder.bitLogp(false, 3);
}

/** Codes no time-frequency change in any band, keeping room for the tf_select flag, which is then not needed. */
function encodeTimeFrequency(encoder: RangeEncoder, totalBits: number): void {
	const budget = totalBits - (encoder.tell() + 5 <= totalBits ? 1 : 0);
	let logp = 4;
	for (let band = 0; band < celtMode().edges.length - 1; band++) {
		if (encoder.tell() + logp <= budget) encoder.bitLogp(false, logp);
		logp = 5;
	}
}

/** Codes the spreading, no boost for any band, and the neutral trim, each where the frame has room. */
function encodeBandSettings(encoder: RangeEncoder, totalBits: number): void {
	if (encoder.tell() + 4 <= totalBits) encoder.icdf(SPREAD_NORMAL, SPREAD_ICDF, 5);
	const total = totalBits << BITRES;
	// Every band's cap is above zero in this mode, so each may be boosted, and is told not to be.
	for (let band = 0; band < celtMode().edges.length - 1; band++) {
		if (encoder.tellFrac() + (6 << BITRES) < total) encoder.bitLogp(false, 6);
	}
	if (encoder.tellFrac() + (6 << BITRES) <= total) encoder.icdf(TRIM_NEUTRAL, TRIM_ICDF, 7);
}

/**
 * The encoder's side of the allocation's choices: a band is the highest coded when it is one of
 * the lowest two, or deep enough in bits, with some hysteresis around last frame's choice; a mono
 * frame codes no stereo parameters.
 */
function allocationChoices(encoder: RangeEncoder, previousCoded: number): AllocationCoder {
	const { lm } = celtMode();
	return {
		keep: (band, bits, width) => {
			const coded = band + 1;
			const depth = coded > 17 ? (band < previousCoded ? 7 : 9) : 0;
			const kept = coded <= 2 || bits > (((depth * width) << lm) << BITRES) >> 4;
			encoder.bitLogp(kept, 1);
			return kept;
		},
		intensity: () => 0,
		dualStereo: () => false,
	};
}

/** Last frame's coded bands moved at most one band towards this frame's. */
const followed = (previous: number, coded: number) =>
	previous === 0 ? coded : Math.min(previous + 1, Math.max(previous - 1, coded));

/**
 * One 20 ms mono CELT frame of `bytes` bytes, as libopus's encoder makes it at a constant bit rate
 * with long blocks only, intra-coded energy and no post-filter: band energies, then the shape of
 * each band as pulses, with the bits shared out as the decoder works them out.
 */
export function encodeCeltFrame(state: CeltState, pcm: Float32Array, bytes: number): Uint8Array {
	const { energies, shapes } = bandShapes(mdctForward(emphasised(state, pcm)));
	const encoder = rangeEncoder(bytes);
	const totalBits = bytes * 8;
	encodeFlags(encoder, totalBits);
	const error = quantCoarseEnergy(encoder, energies, totalBits);
	encodeTimeFrequency(encoder, totalBits);
	encodeBandSettings(encoder, totalBits);
	const total = (totalBits << BITRES) - encoder.tellFrac() - 1;
	const { lm, edges } = celtMode();
	const bands = edges.length - 1;
	const allocation = computeAllocation(allocationChoices(encoder, state.codedBands), {
		total,
		trim: TRIM_NEUTRAL,
		lm,
		channels: 1,
		end: bands,
		offsets: new Array<number>(bands).fill(0),
		caps: bandCaps(lm, 1),
	});
	state.codedBands = followed(state.codedBands, allocation.codedBands);
	quantFineEnergy(encoder, error, allocation.fineBits);
	quantAllBands(encoder, shapes, allocation, SPREAD_NORMAL);
	const fine = { bits: allocation.fineBits, priorities: allocation.finePriority };
	quantEnergyFinalise(encoder, error, fine, totalBits - encoder.tell());
	return encoder.done();
}
