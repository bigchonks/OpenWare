import type { BitReader } from "./bit-reader.ts";
import type { Mp3Granule } from "./read-mp3-side-info.ts";

/** One channel's scale factors in one granule, with the bits each band's took, which intensity stereo reads. */
export interface Mp3ScaleFactors {
	/** By long band, 22 of them; the last has none. */
	long: number[];
	/** By short band, 13 of them, then window. */
	short: number[][];
	longBits: number[];
	shortBits: number[];
	/** Whether the MPEG-2 coding turned on the high bands' boost. */
	preflag: boolean;
}

/** What else reading scale factors needs: the granule, which comes first in MPEG-1, and the channel's intensity coding. */
export interface ScaleFactorContext {
	granule: Mp3Granule;
	/** The same channel's factors in granule 0 and the groups granule 1 takes from them, in MPEG-1. */
	previous?: Mp3ScaleFactors | undefined;
	shared?: boolean[] | undefined;
	/** Whether this is the right channel of MPEG-2 intensity stereo, which codes its factors differently. */
	intensity: boolean;
}

/** MPEG-1's bits per factor of the low and high bands, by scalefac_compress. */
const SLEN = [
	[0, 0],
	[0, 1],
	[0, 2],
	[0, 3],
	[3, 0],
	[1, 1],
	[1, 2],
	[1, 3],
	[2, 1],
	[2, 2],
	[2, 3],
	[3, 1],
	[3, 2],
	[3, 3],
	[4, 2],
	[4, 3],
];
/** The first long band of each of MPEG-1's four groups, which scfsi shares between granules. */
const GROUPS = [0, 6, 11, 16, 21];
/** MPEG-2's factors per group, by its table row, then long, short or mixed blocks. */
const BAND_COUNTS = [
	[
		[6, 5, 5, 5],
		[9, 9, 9, 9],
		[6, 9, 9, 9],
	],
	[
		[6, 5, 7, 3],
		[9, 9, 12, 6],
		[6, 9, 12, 6],
	],
	[
		[11, 10, 0, 0],
		[18, 18, 0, 0],
		[15, 18, 0, 0],
	],
	[
		[7, 7, 7, 0],
		[12, 12, 12, 0],
		[6, 15, 12, 0],
	],
	[
		[6, 6, 6, 3],
		[12, 9, 9, 6],
		[6, 12, 9, 6],
	],
	[
		[8, 8, 5, 0],
		[15, 12, 9, 0],
		[6, 18, 9, 0],
	],
];

function empty(): Mp3ScaleFactors {
	return {
		long: new Array<number>(22).fill(0),
		short: Array.from({ length: 13 }, () => [0, 0, 0]),
		longBits: new Array<number>(22).fill(0),
		shortBits: new Array<number>(13).fill(0),
		preflag: false,
	};
}

/** Reads short bands `from` to `to`, each window's factor in turn, with `bits` each. */
function readShort(
	reader: BitReader,
	factors: Mp3ScaleFactors,
	[from, to]: number[],
	bits: number,
) {
	for (let band = from ?? 0; band < (to ?? 0); band++) {
		factors.shortBits[band] = bits;
		for (const window of [0, 1, 2]) (factors.short[band] ?? [])[window] = reader.bits(bits);
	}
}

/** Reads long bands `from` to `to`, or takes them from granule 0 where scfsi says so. */
function readLong(reader: BitReader, factors: Mp3ScaleFactors, [from, to]: number[], bits: number) {
	for (let band = from ?? 0; band < (to ?? 0); band++) {
		factors.longBits[band] = bits;
		factors.long[band] = reader.bits(bits);
	}
}

/** MPEG-1's short block factors, `low` and `high` bits for the bands below and from 6; mixed blocks start with 8 long bands. */
function readMpeg1Short(
	reader: BitReader,
	factors: Mp3ScaleFactors,
	granule: Mp3Granule,
	[low, high]: number[],
) {
	if (granule.mixed) readLong(reader, factors, [0, 8], low ?? 0);
	readShort(reader, factors, [granule.mixed ? 3 : 0, 6], low ?? 0);
	readShort(reader, factors, [6, 12], high ?? 0);
}

/** MPEG-1's long block factors in four groups, each read, or in granule 1 taken from granule 0 where scfsi says so. */
function readMpeg1Long(
	reader: BitReader,
	factors: Mp3ScaleFactors,
	context: ScaleFactorContext,
	[low, high]: number[],
) {
	const { previous, shared = [] } = context;
	const bits = [low, low, high, high];
	GROUPS.slice(0, 4).forEach((from, group) => {
		const span = [from, GROUPS[group + 1] ?? from];
		if (previous !== undefined && shared[group]) copyGroup(factors, previous, span);
		else readLong(reader, factors, span, bits[group] ?? 0);
	});
}

/** MPEG-1's scale factors: long bands in four groups, short bands in two, or both for mixed blocks. */
function readMpeg1(reader: BitReader, context: ScaleFactorContext): Mp3ScaleFactors {
	const { granule } = context;
	const bits = SLEN[granule.scaleCompress] ?? [0, 0];
	const factors = empty();
	factors.preflag = granule.preflag;
	if (granule.blockType === 2) readMpeg1Short(reader, factors, granule, bits);
	else readMpeg1Long(reader, factors, context, bits);
	return factors;
}

function copyGroup(
	factors: Mp3ScaleFactors,
	previous: Mp3ScaleFactors,
	[from = 0, to = 0]: number[],
) {
	for (let band = from; band < to; band++) {
		factors.long[band] = previous.long[band] ?? 0;
		factors.longBits[band] = previous.longBits[band] ?? 0;
	}
}

/** MPEG-2's bits per factor of each group, its table row and preflag, from a normal channel's scalefac_compress. */
function normalSlen(compress: number): { slen: number[]; row: number; preflag: boolean } {
	if (compress < 400) {
		const [a, b] = [compress >> 4, compress & 15];
		return { slen: [Math.floor(a / 5), a % 5, b >> 2, b & 3], row: 0, preflag: false };
	}
	if (compress < 500) {
		const a = compress - 400;
		return { slen: [Math.floor((a >> 2) / 5), (a >> 2) % 5, a & 3, 0], row: 1, preflag: false };
	}
	const a = compress - 500;
	return { slen: [Math.floor(a / 3), a % 3, 0, 0], row: 2, preflag: true };
}

/** The same for the right channel of intensity stereo, whose scalefac_compress is halved first. */
function intensitySlen(compress: number): { slen: number[]; row: number; preflag: boolean } {
	const a = compress >> 1;
	if (a < 180) {
		return {
			slen: [Math.floor(a / 36), Math.floor((a % 36) / 6), (a % 36) % 6, 0],
			row: 3,
			preflag: false,
		};
	}
	if (a < 244) {
		const b = a - 180;
		return { slen: [(b % 64) >> 4, (b % 16) >> 2, b % 4, 0], row: 4, preflag: false };
	}
	const b = a - 244;
	return { slen: [Math.floor(b / 3), b % 3, 0, 0], row: 5, preflag: false };
}

/** Puts factor number `slot` of a granule's sequence, `value` of `bits` bits, into its band: long first, then short by band and window. */
function place(factors: Mp3ScaleFactors, granule: Mp3Granule, [slot, value, bits]: number[]) {
	const [at = 0, read = 0, width = 0] = [slot, value, bits];
	const longSlots = granule.blockType !== 2 ? 22 : granule.mixed ? 6 : 0;
	if (at < longSlots) {
		factors.long[at] = read;
		factors.longBits[at] = width;
		return;
	}
	const first = granule.mixed ? 3 : 0;
	const band = first + Math.floor((at - longSlots) / 3);
	(factors.short[band] ?? [])[(at - longSlots) % 3] = read;
	factors.shortBits[band] = width;
}

/** MPEG-2's scale factors: groups of bands of the sizes its table gives, each with its own bits. */
function readMpeg2(reader: BitReader, context: ScaleFactorContext): Mp3ScaleFactors {
	const { granule } = context;
	const coding = (context.intensity ? intensitySlen : normalSlen)(granule.scaleCompress);
	const blocks = granule.blockType === 2 ? (granule.mixed ? 2 : 1) : 0;
	const counts = BAND_COUNTS[coding.row]?.[blocks] ?? [];
	const factors = empty();
	factors.preflag = coding.preflag;
	let slot = 0;
	counts.forEach((count, group) => {
		const bits = coding.slen[group] ?? 0;
		for (let i = 0; i < count; i++) place(factors, granule, [slot++, reader.bits(bits), bits]);
	});
	return factors;
}

/** The scale factors at the start of a granule's main data, read the MPEG-1 or MPEG-2 way. */
export function readMp3ScaleFactors(
	reader: BitReader,
	context: ScaleFactorContext,
	mpeg1: boolean,
): Mp3ScaleFactors {
	return mpeg1 ? readMpeg1(reader, context) : readMpeg2(reader, context);
}
