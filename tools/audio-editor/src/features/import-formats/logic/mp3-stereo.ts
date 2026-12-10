import type { Mp3Bands } from "./mp3-bands.ts";
import type { Mp3FrameHeader } from "./mp3-frame-header.ts";
import type { Mp3ScaleFactors } from "./read-mp3-scale-factors.ts";
import type { Mp3Granule } from "./read-mp3-side-info.ts";

/** What joint stereo decoding takes: the frame header, and the right channel's coding in the granule. */
export interface StereoContext {
	header: Mp3FrameHeader;
	granule: Mp3Granule;
	factors: Mp3ScaleFactors;
	bands: Mp3Bands;
}

/** The lines of one scale factor band: a long one, or one window of a short one, its windows interleaved. */
interface Band {
	lines: number[];
	/** The intensity position the right channel's scale factor gives, and the bits it took. */
	position: number;
	bits: number;
}

/** Turns mid and side into left and right at `lines`. */
function midSide(left: Float64Array, right: Float64Array, lines: Iterable<number>): void {
	for (const i of lines) {
		const [mid = 0, side = 0] = [left[i], right[i]];
		left[i] = (mid + side) * Math.SQRT1_2;
		right[i] = (mid - side) * Math.SQRT1_2;
	}
}

const range = (from: number, to: number) =>
	Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** The long bands of lines below `end`, each with its intensity position; band 21 takes band 20's. */
function longBands(context: StereoContext, end: number): Band[] {
	const { bands, factors } = context;
	return range(0, 22)
		.filter((band) => (bands.long[band] ?? end) < end)
		.map((band) => {
			const source = Math.min(band, 20);
			const lines = range(bands.long[band] ?? 0, Math.min(bands.long[band + 1] ?? 0, end));
			return { lines, position: factors.long[source] ?? 0, bits: factors.longBits[source] ?? 0 };
		});
}

/** The short bands from `first` of one window; band 12 takes band 11's position. */
function shortBands(context: StereoContext, first: number, window: number): Band[] {
	const { bands, factors } = context;
	return range(first, 13).map((band) => {
		const source = Math.min(band, 11);
		const start = (bands.short[band] ?? 0) * 3;
		const width = (bands.short[band + 1] ?? 0) - (bands.short[band] ?? 0);
		const lines = range(0, width).map((j) => start + 3 * j + window);
		const position = factors.short[source]?.[window] ?? 0;
		return { lines, position, bits: factors.shortBits[source] ?? 0 };
	});
}

/** The bands above the last one where the right channel has sound, which intensity stereo codes. */
function silentTop(bands: Band[], right: Float64Array): Band[] {
	let top = bands.length;
	while (top > 0 && (bands[top - 1]?.lines ?? []).every((i) => right[i] === 0)) top--;
	return bands.slice(top);
}

/** The bands intensity stereo applies to: by window for short blocks, and for the long lines of mixed ones only when the short ones are silent. */
function intensityBands(context: StereoContext, right: Float64Array): Band[] {
	const { granule } = context;
	if (granule.blockType !== 2) return silentTop(longBands(context, 576), right);
	const first = granule.mixed ? 3 : 0;
	const windows = [0, 1, 2].map((window) => silentTop(shortBands(context, first, window), right));
	const allSilent = windows.every(
		(bands, w) => bands.length === shortBands(context, first, w).length,
	);
	const long = granule.mixed && allSilent ? silentTop(longBands(context, 36), right) : [];
	return [...long, ...windows.flat()];
}

/** The left and right gains of intensity position `position`, or undefined where the position says none. */
function gains(context: StereoContext, band: Band): [number, number] | undefined {
	if (context.header.granules === 2) {
		if (band.position >= 7) return undefined;
		const ratio = Math.tan((band.position * Math.PI) / 12);
		return [ratio / (1 + ratio), 1 / (1 + ratio)];
	}
	if (band.position === 2 ** band.bits - 1 && band.bits > 0) return undefined;
	const step = context.granule.scaleCompress & 1 ? Math.SQRT1_2 : 2 ** -0.25;
	if (band.position % 2 === 1) return [step ** ((band.position + 1) / 2), 1];
	return [1, step ** (band.position / 2)];
}

/** Undoes intensity stereo where the right channel is silent and its scale factors give a position; returns which lines it coded. */
function intensityStereo(
	left: Float64Array,
	right: Float64Array,
	context: StereoContext,
): Uint8Array {
	const coded = new Uint8Array(576);
	for (const band of intensityBands(context, right)) {
		const both = gains(context, band);
		if (both === undefined) continue;
		for (const i of band.lines) {
			const value = left[i] ?? 0;
			[left[i], right[i], coded[i]] = [value * both[0], value * both[1], 1];
		}
	}
	return coded;
}

/**
 * Undoes joint stereo in one granule: intensity stereo where the right channel is silent and its
 * scale factors give a position, and mid/side stereo on the other lines when the frame uses it.
 */
export function mp3Stereo([left, right]: Float64Array[], context: StereoContext): void {
	if (left === undefined || right === undefined || context.header.mode !== 1) return;
	const extension = context.header.modeExtension;
	const coded = extension & 1 ? intensityStereo(left, right, context) : new Uint8Array(576);
	if (extension & 2)
		midSide(
			left,
			right,
			range(0, 576).filter((i) => coded[i] === 0),
		);
}
