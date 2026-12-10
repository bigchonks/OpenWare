import type { Mp3Granule } from "./read-mp3-side-info.ts";

const SUBBANDS = 32;
const LINES = 18;

/** The alias reduction butterflies' cosines and sines, from the coefficients of ISO/IEC 11172-3 table B.9. */
const ALIAS = [-0.6, -0.535, -0.33, -0.185, -0.095, -0.041, -0.0142, -0.0037].map((c) => [
	1 / Math.sqrt(1 + c * c),
	c / Math.sqrt(1 + c * c),
]);

/** cos(π/(2n) · (2i + 1 + n/2) · (2k + 1)), the IMDCT of n outputs from n/2 lines. */
function imdctTable(n: number): Float64Array[] {
	return Array.from({ length: n }, (_, i) =>
		Float64Array.from({ length: n / 2 }, (_, k) =>
			Math.cos((Math.PI / (2 * n)) * (2 * i + 1 + n / 2) * (2 * k + 1)),
		),
	);
}

const LONG = imdctTable(36);
const SHORT = imdctTable(12);
const sine = (i: number, n: number) => Math.sin((Math.PI / n) * (i + 0.5));

/** The windows of the normal, start and stop long blocks, by block type; type 2 uses SHORT_WINDOW three times. */
const WINDOWS: Record<number, Float64Array> = {
	0: Float64Array.from({ length: 36 }, (_, i) => sine(i, 36)),
	1: Float64Array.from({ length: 36 }, (_, i) => {
		if (i < 18) return sine(i, 36);
		if (i < 24) return 1;
		return i < 30 ? sine(i - 18, 12) : 0;
	}),
	3: Float64Array.from({ length: 36 }, (_, i) => {
		if (i < 6) return 0;
		if (i < 12) return sine(i - 6, 12);
		return i < 18 ? 1 : sine(i, 36);
	}),
};
const SHORT_WINDOW = Float64Array.from({ length: 12 }, (_, i) => sine(i, 12));

/** Reduces the aliasing between neighbouring long subbands below `subbands`. */
function reduceAliasing(xr: Float64Array, subbands: number): void {
	for (let sb = 1; sb < subbands; sb++) {
		ALIAS.forEach(([cs = 0, ca = 0], i) => {
			const [up, down] = [18 * sb - 1 - i, 18 * sb + i];
			const [a = 0, b = 0] = [xr[up], xr[down]];
			xr[up] = a * cs - b * ca;
			xr[down] = b * cs + a * ca;
		});
	}
}

/** The 36 windowed outputs of a long block's 18 lines. */
function longBlock(xr: Float64Array, at: number, window: Float64Array): Float64Array {
	const out = new Float64Array(36);
	for (let i = 0; i < 36; i++) {
		const row = LONG[i] as Float64Array;
		let sum = 0;
		for (let k = 0; k < LINES; k++) sum += (xr[at + k] ?? 0) * (row[k] ?? 0);
		out[i] = sum * (window[i] ?? 0);
	}
	return out;
}

/** Output `i` of the IMDCT of short window `window`'s 6 lines, interleaved from `at`, windowed. */
function shortOutput(xr: Float64Array, [at, window, i]: number[]): number {
	const row = SHORT[i ?? 0] as Float64Array;
	let sum = 0;
	for (let k = 0; k < 6; k++) sum += (xr[(at ?? 0) + 3 * k + (window ?? 0)] ?? 0) * (row[k] ?? 0);
	return sum * (SHORT_WINDOW[i ?? 0] ?? 0);
}

/** The 36 outputs of three short blocks, each window's 6 lines interleaved at `at`, overlapped 6 apart from sample 6 on. */
function shortBlocks(xr: Float64Array, at: number): Float64Array {
	const out = new Float64Array(36);
	for (let window = 0; window < 3; window++) {
		for (let i = 0; i < 12; i++)
			out[6 + 6 * window + i] = (out[6 + 6 * window + i] ?? 0) + shortOutput(xr, [at, window, i]);
	}
	return out;
}

/** The 36 outputs of subband `sb`: a long block with its window, or three short blocks, as the granule's block type says. */
function subbandBlock(xr: Float64Array, granule: Mp3Granule, sb: number): Float64Array {
	const at = sb * LINES;
	const short = granule.blockType === 2;
	if (short && !(granule.mixed && sb < 2)) return shortBlocks(xr, at);
	const window = WINDOWS[short ? 0 : granule.blockType] ?? (WINDOWS[0] as Float64Array);
	return longBlock(xr, at, window);
}

/** Reduces the aliasing between the long subbands: all of them, the lowest two of mixed blocks, none of short ones. */
function reduceLongAliasing(xr: Float64Array, granule: Mp3Granule): void {
	if (granule.blockType !== 2) reduceAliasing(xr, SUBBANDS);
	else if (granule.mixed) reduceAliasing(xr, 2);
}

/** Where a subband's block goes: the output, the overlap kept between granules, and the subband. */
interface SubbandOutput {
	out: Float64Array;
	overlap: Float64Array;
	sb: number;
}

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** Adds the block's first half to the last granule's second half, inverting every other sample of odd subbands, and keeps its second half. */
function overlapSubband(block: Float64Array, { out, overlap, sb }: SubbandOutput): void {
	const at = sb * LINES;
	for (let t = 0; t < LINES; t++) {
		const inverted = sb % 2 === 1 && t % 2 === 1;
		const value = valueAt(block, t) + valueAt(overlap, at + t);
		out[at + t] = inverted ? -value : value;
		overlap[at + t] = valueAt(block, t + LINES);
	}
}

/**
 * The subband samples of one channel of a granule, 18 of each of the 32 subbands at 18 · sb + t:
 * alias reduction, the IMDCT of each subband with its block's window, overlapped with the last
 * granule's second half from `overlap`, which keeps this one's, then every other sample of odd
 * subbands inverted.
 */
export function mp3Hybrid(
	xr: Float64Array,
	granule: Mp3Granule,
	overlap: Float64Array,
): Float64Array {
	reduceLongAliasing(xr, granule);
	const out = new Float64Array(SUBBANDS * LINES);
	for (let sb = 0; sb < SUBBANDS; sb++)
		overlapSubband(subbandBlock(xr, granule, sb), { out, overlap, sb });
	return out;
}
