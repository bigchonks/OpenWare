import { bandCaps } from "../../../shared/band-caps.ts";
import { celtMode } from "../../../shared/celt-mode.ts";
import { type AllocationCoder, computeAllocation } from "../../../shared/compute-allocation.ts";
import { antiCollapse } from "./anti-collapse.ts";
import type { CeltDecoderState } from "./celt-decoder-state.ts";
import { celtImdct } from "./celt-imdct.ts";
import { type CombSetting, combFilter } from "./comb-filter.ts";
import { decodeBands } from "./decode-bands.ts";
import { decodeCoarseEnergy } from "./decode-coarse-energy.ts";
import { decodeFinalEnergy } from "./decode-final-energy.ts";
import { decodeFineEnergy } from "./decode-fine-energy.ts";
import { decodeTimeFrequency } from "./decode-time-frequency.ts";
import { type RangeDecoder, rangeDecoder } from "./range-decoder.ts";

const BITRES = 3;
const SHORT_BLOCK = 120;
/** The pre-emphasis filter's coefficient, as libopus has it in Q15. */
const PRE_EMPHASIS = 0.8500061035;
/** CELT works on samples scaled to 16-bit integers. */
const SIGNAL_SCALE = 32768;
const TAPSET_ICDF = [2, 1, 0];
const SPREAD_ICDF = [25, 23, 2, 0];
const TRIM_ICDF = [126, 124, 119, 109, 87, 41, 19, 9, 4, 2, 0];
const SPREAD_NORMAL = 2;

/** How a frame is coded: its size as log2 of its short blocks, its bands, and the channels in it, which may differ from the decoder's. */
export interface CeltFrameLayout {
	lm: number;
	end: number;
	channels: number;
}

/** What the start of a frame says: whether it is silent, its post-filter, whether it is transient and intra-coded. */
interface FrameFlags {
	silence: boolean;
	postFilter: CombSetting;
	transient: boolean;
	intra: boolean;
}

/** The post-filter's pitch, gain and tap set, where the frame has the bits for them. */
function readPostFilter(decoder: RangeDecoder, totalBits: number): CombSetting {
	if (decoder.tell() + 16 > totalBits || !decoder.bitLogp(1))
		return { period: 0, gain: 0, tapset: 0 };
	const octave = decoder.uint(6);
	const period = (16 << octave) + decoder.bits(4 + octave) - 1;
	const gain = 0.09375 * (decoder.bits(3) + 1);
	const tapset = decoder.tell() + 2 <= totalBits ? decoder.icdf(TAPSET_ICDF, 2) : 0;
	return { period, gain, tapset };
}

function readFlags(decoder: RangeDecoder, lm: number): FrameFlags {
	const totalBits = decoder.size * 8;
	const tell = decoder.tell();
	const silence = tell >= totalBits || (tell === 1 && decoder.bitLogp(15));
	if (silence) decoder.useAll();
	const postFilter = readPostFilter(decoder, totalBits);
	const transient = lm > 0 && decoder.tell() + 3 <= totalBits && decoder.bitLogp(3);
	const intra = decoder.tell() + 3 <= totalBits && decoder.bitLogp(3);
	return { silence, postFilter, transient, intra };
}

/** Each band's boost, in eighth bits, coded as a run of flags while the frame has the bits and the band its cap. */
function readBoosts(
	decoder: RangeDecoder,
	layout: CeltFrameLayout,
	caps: readonly number[],
): { offsets: number[]; total: number } {
	const budget = { total: decoder.size * 8 * 8, logp: 6 };
	const offsets = caps.map((cap, band) =>
		band < layout.end ? readBoost(decoder, layout, [band, cap], budget) : 0,
	);
	return { offsets, total: budget.total };
}

/** What the boosts so far leave: the frame's eighth bits, and how likely the next boost's first flag is. */
interface BoostBudget {
	total: number;
	logp: number;
}

/** Band `band`'s boost: a flag per quantum while the frame has the bits and the band its cap, the first less likely. */
function readBoost(
	decoder: RangeDecoder,
	layout: CeltFrameLayout,
	[band = 0, cap = 0]: number[],
	budget: BoostBudget,
): number {
	const { edges } = celtMode();
	const width = (layout.channels * ((edges[band + 1] ?? 0) - (edges[band] ?? 0))) << layout.lm;
	const quanta = Math.min(width << BITRES, Math.max(6 << BITRES, width));
	let logp = budget.logp;
	let boost = 0;
	while (
		decoder.tellFrac() + (logp << BITRES) < budget.total &&
		boost < cap &&
		decoder.bitLogp(logp)
	) {
		boost += quanta;
		budget.total -= quanta;
		logp = 1;
	}
	if (boost > 0) budget.logp = Math.max(2, budget.logp - 1);
	return boost;
}

/** The decoder's side of the allocation's choices: each is read from the frame. */
function readChoices(decoder: RangeDecoder): AllocationCoder {
	return {
		keep: () => decoder.bitLogp(1),
		intensity: (bands) => decoder.uint(bands),
		dualStereo: () => decoder.bitLogp(1),
	};
}

/** The spectrum of a channel: each band's shape times its energy, nothing above the coded bands or in a silent frame. */
function denormalised(
	shape: Float64Array,
	energies: Float64Array,
	layout: CeltFrameLayout,
	channel: number,
): Float64Array {
	const { edges, means } = celtMode();
	const out = new Float64Array(shape.length);
	for (let band = 0; band < layout.end; band++) {
		const gain = 2 ** Math.min(32, (energies[channel * 21 + band] ?? 0) + (means[band] ?? 0));
		for (let j = (edges[band] ?? 0) << layout.lm; j < (edges[band + 1] ?? 0) << layout.lm; j++)
			out[j] = (shape[j] ?? 0) * gain;
	}
	return out;
}

/** Each output channel's spectrum, the coded channels copied to two outputs or mixed down to one. */
function outputSpectra(
	spectra: Float64Array[],
	state: CeltDecoderState,
	layout: CeltFrameLayout,
): Float64Array[] {
	const coded = spectra.map((shape, channel) =>
		denormalised(shape, state.energies, layout, channel),
	);
	const [first = new Float64Array(), second] = coded;
	if (state.channels === 2) return [first, second ?? first];
	return [second === undefined ? first : first.map((value, i) => 0.5 * (value + (second[i] ?? 0)))];
}

/** Inverse transforms a channel's spectrum into its history after the frame's start: one long block, or interleaved short ones. */
function synthesise(
	spectrum: Float64Array,
	history: Float64Array,
	layout: CeltFrameLayout,
	transient: boolean,
): void {
	const n = SHORT_BLOCK << layout.lm;
	const blocks = transient ? 1 << layout.lm : 1;
	const size = n / blocks;
	const start = history.length - celtMode().overlap - n;
	for (let block = 0; block < blocks; block++) {
		const coefficients = new Float64Array(size);
		for (let k = 0; k < size; k++) coefficients[k] = spectrum[block + blocks * k] ?? 0;
		celtImdct(coefficients, history, start + size * block);
	}
}

/** Runs the post-filter over the frame: from the old setting to the current over the first short block, then to the new one. */
function postFilter(state: CeltDecoderState, start: number, n: number, next: CombSetting): void {
	const { old, current } = state.postFilter;
	for (const history of state.history) {
		combFilter(history, [start, SHORT_BLOCK], old, current);
		if (n > SHORT_BLOCK) combFilter(history, [start + SHORT_BLOCK, n - SHORT_BLOCK], current, next);
	}
	state.postFilter = { old: n > SHORT_BLOCK ? next : current, current: next };
}

/** The frame's output samples of each channel, de-emphasised and scaled to -1 to 1. */
function deemphasised(state: CeltDecoderState, start: number, n: number): Float32Array[] {
	return state.history.map((history, channel) => {
		const out = new Float32Array(n);
		let memory = state.emphasis[channel] ?? 0;
		for (let j = 0; j < n; j++) {
			const value = (history[start + j] ?? 0) + memory + 1e-30;
			memory = PRE_EMPHASIS * value;
			out[j] = value / SIGNAL_SCALE;
		}
		state.emphasis[channel] = memory;
		return out;
	});
}

/** Keeps the frame's energies for the next frames: mono copied to both channels, the last two frames' for anti-collapse, none above the coded bands. */
function keepEnergies(state: CeltDecoderState, layout: CeltFrameLayout, transient: boolean): void {
	const { energies, previousLog, beforePreviousLog } = state;
	if (layout.channels === 1) energies.copyWithin(21, 0, 21);
	if (transient) previousLog.set(previousLog.map((value, i) => Math.min(value, energies[i] ?? 0)));
	else {
		beforePreviousLog.set(previousLog);
		previousLog.set(energies);
	}
	for (const offset of [0, 21]) {
		energies.fill(0, offset + layout.end, offset + 21);
		previousLog.fill(-28, offset + layout.end, offset + 21);
		beforePreviousLog.fill(-28, offset + layout.end, offset + 21);
	}
}

/** Decodes the energies, the allocation and the band shapes of a frame that is not silent, then anti-collapse. */
function decodeContent(
	decoder: RangeDecoder,
	state: CeltDecoderState,
	layout: CeltFrameLayout,
	flags: FrameFlags,
) {
	decodeCoarseEnergy(decoder, state.energies, { ...layout, intra: flags.intra });
	const tf = decodeTimeFrequency(decoder, layout.lm, flags.transient, layout.end);
	const spread =
		decoder.tell() + 4 <= decoder.size * 8 ? decoder.icdf(SPREAD_ICDF, 5) : SPREAD_NORMAL;
	const caps = bandCaps(layout.lm, layout.channels);
	const boosts = readBoosts(decoder, layout, caps);
	const trim = decoder.tellFrac() + (6 << BITRES) <= boosts.total ? decoder.icdf(TRIM_ICDF, 7) : 5;
	const bits = ((decoder.size * 8) << BITRES) - decoder.tellFrac() - 1;
	const reserve =
		flags.transient && layout.lm >= 2 && bits >= (layout.lm + 2) << BITRES ? 1 << BITRES : 0;
	const request = {
		total: bits - reserve,
		trim,
		lm: layout.lm,
		channels: layout.channels,
		end: layout.end,
		offsets: boosts.offsets,
		caps,
	};
	const allocation = computeAllocation(readChoices(decoder), request);
	decodeFineEnergy(
		decoder,
		state.energies,
		allocation.fineBits.slice(0, layout.end),
		layout.channels,
	);
	const totalBits = ((decoder.size * 8) << BITRES) - reserve;
	const bandsFrame = {
		...layout,
		shortBlocks: flags.transient,
		spread,
		tf,
		allocation,
		totalBits,
		seed: state.seed,
		invertible: state.channels === 2,
	};
	const bands = decodeBands(decoder, bandsFrame);
	const collapsed = reserve > 0 && decoder.bits(1) === 1;
	const fine = {
		bits: allocation.fineBits.slice(0, layout.end),
		priorities: allocation.finePriority,
	};
	decodeFinalEnergy(decoder, state.energies, fine, [
		decoder.size * 8 - decoder.tell(),
		layout.channels,
	]);
	if (collapsed) {
		const frame = {
			...layout,
			energies: state.energies,
			previous: state.previousLog,
			beforePrevious: state.beforePreviousLog,
			pulses: allocation.pulses,
			seed: bands.seed,
		};
		antiCollapse(bands.spectra, bands.collapse, frame);
	}
	return bands.spectra;
}

/** Moves each channel's history back by a frame of `n` samples; returns where the new frame starts in it. */
function shiftHistory(state: CeltDecoderState, n: number): number {
	const { overlap } = celtMode();
	const length = state.history[0]?.length ?? 0;
	for (const history of state.history) history.copyWithin(0, n, length - overlap / 2);
	return length - overlap - n;
}

/** Gives a mono frame each band's louder energy of the two channels the decoder keeps. */
function foldEnergies(energies: Float64Array): void {
	for (let band = 0; band < 21; band++)
		energies[band] = Math.max(energies[band] ?? 0, energies[21 + band] ?? 0);
}

/** The empty spectra of a silent frame, whose energies all drop to the floor. */
function silentSpectra(state: CeltDecoderState, layout: CeltFrameLayout): Float64Array[] {
	state.energies.fill(-28);
	return Array.from({ length: layout.channels }, () => new Float64Array(SHORT_BLOCK << layout.lm));
}

/**
 * Decodes one CELT frame into each of the decoder's channels, as libopus's celt_decode_with_ec
 * does: the frame's flags, energies, allocation and band shapes, then the inverse MDCT, the pitch
 * post-filter and de-emphasis. A frame of fewer than two bytes is lost and decodes as silence.
 */
export function decodeCeltFrame(
	state: CeltDecoderState,
	frame: Uint8Array,
	layout: CeltFrameLayout,
): Float32Array[] {
	const n = SHORT_BLOCK << layout.lm;
	const start = shiftHistory(state, n);
	if (frame.length < 2) return state.history.map(() => new Float32Array(n));
	if (layout.channels === 1) foldEnergies(state.energies);
	const decoder = rangeDecoder(frame);
	const flags = readFlags(decoder, layout.lm);
	const spectra = flags.silence
		? silentSpectra(state, layout)
		: decodeContent(decoder, state, layout, flags);
	const coded = flags.silence ? { ...layout, end: 0 } : layout;
	outputSpectra(spectra, state, coded).forEach((spectrum, channel) => {
		synthesise(spectrum, state.history[channel] as Float64Array, layout, flags.transient);
	});
	postFilter(state, start, n, flags.postFilter);
	const output = deemphasised(state, start, n);
	keepEnergies(state, layout, flags.transient);
	state.seed = decoder.range;
	return output;
}
