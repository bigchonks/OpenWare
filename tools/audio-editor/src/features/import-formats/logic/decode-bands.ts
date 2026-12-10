import { celtMode } from "../../../shared/celt-mode.ts";
import type { Allocation } from "../../../shared/compute-allocation.ts";
import { type BandRequest, decodeBand } from "./decode-band.ts";
import { decodeBandStereo } from "./decode-band-stereo.ts";
import type { BandDecoding } from "./decode-partition.ts";
import type { RangeDecoder } from "./range-decoder.ts";

const BITRES = 3;
const SPREAD_AGGRESSIVE = 3;

/** What decoding a frame's band shapes takes: its size, channels, blocks and settings, its bits, and the noise seed. */
export interface BandsFrame {
	lm: number;
	end: number;
	channels: number;
	shortBlocks: boolean;
	spread: number;
	tf: readonly number[];
	allocation: Allocation;
	/** The frame's eighth bits less those held back for anti-collapse. */
	totalBits: number;
	seed: number;
	invertible: boolean;
}

/** Each channel's normalised spectrum, which blocks of each band and channel hold pulses, and the seed after. */
export interface DecodedBands {
	spectra: Float64Array[];
	collapse: Uint8Array;
	seed: number;
}

/** The running state of the band loop: the folding buffers, where folding starts, and the balance of bits. */
interface Folding {
	norms: Float64Array[];
	lowbandOffset: number;
	updateLowband: boolean;
	balance: number;
	dualStereo: boolean;
}

/** Where a band lies: its index, first bin and bins, with the frame's short blocks per bin. */
interface Band {
	index: number;
	from: number;
	n: number;
	blocks: number;
}

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

function bandOf(frame: BandsFrame, index: number): Band {
	const m = 1 << frame.lm;
	const { edges } = celtMode();
	const from = m * valueAt(edges, index);
	return {
		index,
		from,
		n: m * valueAt(edges, index + 1) - from,
		blocks: frame.shortBlocks ? m : 1,
	};
}

/** The eighth bits band `band` gets: its allocation and a share of the balance, within what the frame has left. */
function bandBits(frame: BandsFrame, band: number, balance: number, remaining: number): number {
	const { codedBands, pulses } = frame.allocation;
	if (band >= codedBands) return 0;
	const share = Math.trunc(balance / Math.min(3, codedBands - band));
	return Math.max(0, Math.min(16383, remaining + 1, valueAt(pulses, band) + share));
}

/** Whether the band folds from the bands below: once there is a band to fold from, unless aggressive spreading makes noise do. */
function folds(frame: BandsFrame, state: Folding, band: Band): boolean {
	const aggressive =
		frame.spread === SPREAD_AGGRESSIVE && band.blocks === 1 && valueAt(frame.tf, band.index) >= 0;
	return state.lowbandOffset !== 0 && !aggressive;
}

/** The first and end bands whose bins the fold from `effective` covers, the end after the last. */
function foldedBands(
	frame: BandsFrame,
	state: Folding,
	band: Band,
	effective: number,
): [number, number] {
	const m = 1 << frame.lm;
	const { edges } = celtMode();
	let start = state.lowbandOffset - 1;
	while (start > 0 && m * valueAt(edges, start) > effective) start--;
	let end = state.lowbandOffset;
	while (end < band.index && m * valueAt(edges, end) < effective + band.n) end++;
	return [start, Math.max(end, start + 1)];
}

/** Where band `band` folds from, -1 for noise, and the collapse masks of the bands it folds from, by channel. */
function foldSource(
	frame: BandsFrame,
	state: Folding,
	band: Band,
	collapse: Uint8Array,
): [number, number, number] {
	const all = (1 << band.blocks) - 1;
	if (!folds(frame, state, band)) return [-1, all, all];
	const effective = Math.max(0, bandOf(frame, state.lowbandOffset).from - band.n);
	const [start, end] = foldedBands(frame, state, band, effective);
	let [x, y] = [0, 0];
	for (let i = start; i < end; i++) {
		x |= valueAt(collapse, i * frame.channels);
		y |= valueAt(collapse, i * frame.channels + frame.channels - 1);
	}
	return [effective, x, y];
}

/** The band's request for channel buffer `norm`: its bits, the band below to fold from, and where it goes for later folding. */
function requestFor(
	frame: BandsFrame,
	band: Band,
	norm: Float64Array | undefined,
	[bits, effective, fill]: number[],
): BandRequest {
	const last = band.index === frame.end - 1;
	const start = effective ?? -1;
	return {
		bits: bits ?? 0,
		blocks: band.blocks,
		lowband: start >= 0 ? norm?.subarray(start, start + band.n) : undefined,
		lm: frame.lm,
		lowbandOut: last ? undefined : norm?.subarray(band.from, band.from + band.n),
		gain: 1,
		fill: fill ?? 0,
	};
}

/** What decoding one band of every channel takes. */
interface BandStep {
	coding: BandDecoding;
	frame: BandsFrame;
	state: Folding;
	band: Band;
}

/** Decodes the band of every channel with `bits`, coded jointly, as dual stereo, or mono; returns each channel's collapse mask. */
function decodeChannels(
	step: BandStep,
	spectra: Float64Array[],
	[bits = 0, effective = -1, xMask = 0, yMask = 0]: number[],
): number[] {
	const { coding, frame, state, band } = step;
	const [x = new Float64Array(), y] = spectra.map((spectrum) =>
		spectrum.subarray(band.from, band.from + band.n),
	);
	const [norm, norm2] = state.norms;
	if (state.dualStereo && y !== undefined) {
		const half = Math.trunc(bits / 2);
		const left = decodeBand(coding, x, requestFor(frame, band, norm, [half, effective, xMask]));
		return [left, decodeBand(coding, y, requestFor(frame, band, norm2, [half, effective, yMask]))];
	}
	const request = requestFor(frame, band, norm, [bits, effective, xMask | yMask]);
	const mask =
		y === undefined ? decodeBand(coding, x, request) : decodeBandStereo(coding, [x, y], request);
	return [mask, mask];
}

/** Switches dual stereo off at the intensity band, averaging the two folding buffers below it. */
function endDualStereo(state: Folding, band: Band, intensity: number): void {
	const [norm, norm2] = state.norms;
	if (!state.dualStereo || band.index !== intensity || norm === undefined || norm2 === undefined)
		return;
	state.dualStereo = false;
	for (let j = 0; j < band.from; j++) norm[j] = 0.5 * (valueAt(norm, j) + valueAt(norm2, j));
}

/** Moves the folding start up to band `band` while the bands below are coded deeply enough to fold from. */
function updateFolding(state: Folding, band: Band): void {
	const above = band.from - band.n >= 0 || band.index === 1;
	if (above && (state.updateLowband || state.lowbandOffset === 0)) state.lowbandOffset = band.index;
}

/** The start of the loop over the bands: empty spectra, collapse masks and folding buffers, and the coding state. */
function startBands(decoder: RangeDecoder, frame: BandsFrame) {
	const m = 1 << frame.lm;
	const { edges } = celtMode();
	const normLength = m * valueAt(edges, edges.length - 2);
	const state: Folding = {
		norms: Array.from({ length: frame.channels }, () => new Float64Array(normLength)),
		lowbandOffset: 0,
		updateLowband: true,
		balance: frame.allocation.balance,
		dualStereo: frame.allocation.dualStereo,
	};
	const coding: BandDecoding = {
		decoder,
		band: 0,
		spread: frame.spread,
		intensity: frame.allocation.intensity,
		tfChange: 0,
		remainingBits: 0,
		seed: frame.seed,
		invertible: frame.invertible,
	};
	const spectra = Array.from({ length: frame.channels }, () => new Float64Array(120 * m));
	return { state, coding, spectra, collapse: new Uint8Array(21 * frame.channels) };
}

/**
 * Decodes the normalised shape of every band of every channel, as the decoder side of libopus's
 * quant_all_bands does: each band takes its allocation plus a share of what the bands below saved
 * or overspent, and folds from the bands below where it has no pulses.
 */
export function decodeBands(decoder: RangeDecoder, frame: BandsFrame): DecodedBands {
	const { state, coding, spectra, collapse } = startBands(decoder, frame);
	for (let index = 0; index < frame.end; index++) {
		const band = bandOf(frame, index);
		const tell = decoder.tellFrac();
		if (index > 0) state.balance -= tell;
		coding.remainingBits = frame.totalBits - tell - 1;
		const bits = bandBits(frame, index, state.balance, coding.remainingBits);
		updateFolding(state, band);
		Object.assign(coding, { band: index, tfChange: valueAt(frame.tf, index) });
		const [effective, xMask, yMask] = foldSource(frame, state, band, collapse);
		endDualStereo(state, band, frame.allocation.intensity);
		const [left = 0, right = 0] = decodeChannels({ coding, frame, state, band }, spectra, [
			bits,
			effective,
			xMask,
			yMask,
		]);
		collapse[index * frame.channels] = left;
		collapse[index * frame.channels + frame.channels - 1] = right;
		state.balance += valueAt(frame.allocation.pulses, index) + tell;
		state.updateLowband = bits > band.n << BITRES;
	}
	return { spectra, collapse, seed: coding.seed };
}
