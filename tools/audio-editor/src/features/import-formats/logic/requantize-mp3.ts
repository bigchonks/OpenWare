import type { Mp3Bands } from "./mp3-bands.ts";
import type { Mp3ScaleFactors } from "./read-mp3-scale-factors.ts";
import type { Mp3Granule } from "./read-mp3-side-info.ts";

/** The boost of the high long bands that preflag turns on. */
const PRETAB = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 3, 2, 0];
/** The lines of the long bands of mixed blocks: the two lowest subbands. */
const MIXED_LINES = 36;

/** A quantised value v as sign(v) · |v|^(4/3) · 2^exponent. */
const dequantised = (value: number, exponent: number) =>
	Math.sign(value) * Math.abs(value) ** (4 / 3) * 2 ** exponent;

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** The exponent of long band `band`: the global gain less its scale factor, boosted by preflag. */
function longExponent(parts: Parts, band: number): number {
	const { granule, factors } = parts;
	const boost = factors.preflag ? valueAt(PRETAB, band) : 0;
	return (
		(granule.globalGain - 210) / 4 -
		0.5 * granule.scaleShift * (valueAt(factors.long, band) + boost)
	);
}

/** Requantises long bands up to line `end`, each with its scale factor. */
function longBands(values: Int32Array, out: Float64Array, parts: Parts, end: number): void {
	const edges = parts.bands.long;
	for (let band = 0; band < 22 && valueAt(edges, band) < end; band++) {
		const exponent = longExponent(parts, band);
		const last = Math.min(valueAt(edges, band + 1), end);
		for (let i = valueAt(edges, band); i < last; i++)
			out[i] = dequantised(valueAt(values, i), exponent);
	}
}

/** The exponent of window `window` of short band `band`: the global gain less the window's gain and its scale factor. */
function shortExponent(parts: Parts, band: number, window: number): number {
	const { granule, factors } = parts;
	const factor = valueAt(factors.short[band] ?? [], window);
	return (
		(granule.globalGain - 210) / 4 -
		2 * valueAt(granule.subblockGains, window) -
		0.5 * granule.scaleShift * factor
	);
}

/** Requantises short bands from `first`, writing each band's three windows interleaved line by line, as the IMDCT takes them. */
function shortBands(values: Int32Array, out: Float64Array, parts: Parts, first: number): void {
	const edges = parts.bands.short;
	for (let band = first; band < 13; band++) {
		const start = valueAt(edges, band) * 3;
		const width = valueAt(edges, band + 1) - valueAt(edges, band);
		for (let window = 0; window < 3; window++) {
			const exponent = shortExponent(parts, band, window);
			for (let j = 0; j < width; j++) {
				out[start + 3 * j + window] = dequantised(
					valueAt(values, start + window * width + j),
					exponent,
				);
			}
		}
	}
}

/** What requantising a channel of a granule takes besides its values. */
export interface Parts {
	granule: Mp3Granule;
	factors: Mp3ScaleFactors;
	bands: Mp3Bands;
}

/**
 * The spectrum of one channel of a granule from its quantised values: each scaled by the global
 * gain and its band's scale factor, short bands' windows interleaved as the IMDCT reads them.
 */
export function requantizeMp3(values: Int32Array, parts: Parts): Float64Array {
	const out = new Float64Array(values.length);
	const { granule } = parts;
	if (granule.blockType !== 2) longBands(values, out, parts, values.length);
	else if (!granule.mixed) shortBands(values, out, parts, 0);
	else {
		longBands(values, out, parts, MIXED_LINES);
		shortBands(values, out, parts, 3);
	}
	return out;
}
