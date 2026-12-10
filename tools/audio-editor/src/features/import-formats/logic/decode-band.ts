import { type BandDecoding, decodePartition } from "./decode-partition.ts";
import { decodeSingleBin } from "./decode-single-bin.ts";
import { haar } from "./haar.ts";
import { reorderBlocks } from "./reorder-blocks.ts";

/** The fill bits after recombining: each pair of blocks becomes one, set if either was. */
const BIT_INTERLEAVE = [0, 1, 1, 1, 2, 3, 3, 3, 2, 3, 3, 3, 2, 3, 3, 3];
/** The collapse mask after undoing a recombination: each block's bit stands for two again. */
const BIT_DEINTERLEAVE = [
	0x00, 0x03, 0x0c, 0x0f, 0x30, 0x33, 0x3c, 0x3f, 0xc0, 0xc3, 0xcc, 0xcf, 0xf0, 0xf3, 0xfc, 0xff,
];

/** A band to decode: its bits and short blocks, the folded band below, its size, where its normalised copy goes for later folding, its gain and fill. */
export interface BandRequest {
	bits: number;
	blocks: number;
	lowband: Float64Array | undefined;
	lm: number;
	lowbandOut: Float64Array | undefined;
	gain: number;
	fill: number;
}

/** How the band's resolution was changed: the recombinations, the time divisions, and the blocks and block size the partition sees. */
interface Resolution {
	recombine: number;
	timeDivide: number;
	blocks: number;
	size: number;
	fill: number;
}

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** The fill after recombining two blocks into one, each new block set if either old one was. */
const recombined = (fill: number) =>
	valueAt(BIT_INTERLEAVE, fill & 0xf) | (valueAt(BIT_INTERLEAVE, fill >> 4) << 2);

/** Recombines the folded band's blocks `recombine` times, raising its frequency resolution; returns the fill after. */
function recombine(lowband: Float64Array | undefined, times: number, fill: number): number {
	let filled = fill;
	for (let k = 0; k < times; k++) {
		if (lowband !== undefined) haar(lowband, lowband.length >> k, 1 << k);
		filled = recombined(filled);
	}
	return filled;
}

/** Splits the folded band's blocks in time while the change asks for it and the blocks' size is even. */
function divideTime(
	lowband: Float64Array | undefined,
	resolution: Resolution,
	change: number,
): Resolution {
	const divided = { ...resolution };
	for (let left = change; divided.size % 2 === 0 && left < 0; left++) {
		if (lowband !== undefined) haar(lowband, divided.size, divided.blocks);
		divided.fill |= divided.fill << divided.blocks;
		divided.blocks <<= 1;
		divided.size >>= 1;
		divided.timeDivide++;
	}
	return divided;
}

/** Changes the folded band's resolution, a band of `n` values in `blocks` short blocks, as the band's time-frequency change says, and the fill with it. */
function changeResolution(
	coding: BandDecoding,
	lowband: Float64Array | undefined,
	[n = 0, blocks = 1, fill = 0]: number[],
): Resolution {
	const times = Math.max(0, coding.tfChange);
	const start = {
		recombine: times,
		timeDivide: 0,
		blocks: blocks >> times,
		size: Math.floor(n / blocks) << times,
		fill: recombine(lowband, times, fill),
	};
	return divideTime(lowband, start, coding.tfChange);
}

/** Undoes the resolution change on the decoded band, and the collapse mask with it. */
function restoreResolution(x: Float64Array, resolution: Resolution, mask: number): number {
	let { blocks, size } = resolution;
	let collapse = mask;
	for (let k = 0; k < resolution.timeDivide; k++) {
		blocks >>= 1;
		size <<= 1;
		collapse |= collapse >> blocks;
		haar(x, size, blocks);
	}
	for (let k = 0; k < resolution.recombine; k++) {
		collapse = valueAt(BIT_DEINTERLEAVE, collapse);
		haar(x, x.length >> k, 1 << k);
	}
	return collapse & ((1 << (blocks << resolution.recombine)) - 1);
}

/**
 * Decodes one channel's band as the decoder side of libopus's quant_band does: the folded band's
 * time-frequency resolution changed to the band's, short blocks gathered one after another, the
 * partition decoded, then all of that undone on the band. Returns which short blocks hold pulses.
 */
export function decodeBand(coding: BandDecoding, x: Float64Array, request: BandRequest): number {
	if (x.length === 1) return decodeSingleBin(coding, [x], request.lowbandOut);
	const lowband = request.lowband?.slice(0, x.length);
	const resolution = changeResolution(coding, lowband, [x.length, request.blocks, request.fill]);
	const longBlocks = request.blocks === 1;
	const order = {
		size: resolution.size >> resolution.recombine,
		blocks: resolution.blocks << resolution.recombine,
		hadamard: longBlocks,
	};
	if (resolution.blocks > 1 && lowband !== undefined)
		reorderBlocks(lowband, { ...order, toBlocks: true });
	const part = {
		bits: request.bits,
		blocks: resolution.blocks,
		lowband,
		lm: request.lm,
		gain: request.gain,
		fill: resolution.fill,
	};
	const mask = decodePartition(coding, x, part);
	if (resolution.blocks > 1) reorderBlocks(x, { ...order, toBlocks: false });
	const collapse = restoreResolution(x, resolution, mask);
	if (request.lowbandOut !== undefined) {
		const scale = Math.sqrt(x.length);
		for (let j = 0; j < x.length; j++) request.lowbandOut[j] = scale * (x[j] ?? 0);
	}
	return collapse;
}
