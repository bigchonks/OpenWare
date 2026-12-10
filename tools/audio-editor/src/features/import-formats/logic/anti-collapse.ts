import { celtMode } from "../../../shared/celt-mode.ts";

/** What anti-collapse reads of the frame: its size, channels and bands, its energies now and in the last two frames, its shape bits, and the noise seed. */
export interface CollapseFrame {
	lm: number;
	channels: number;
	end: number;
	energies: Float64Array;
	previous: Float64Array;
	beforePrevious: Float64Array;
	pulses: readonly number[];
	seed: number;
}

/** The next value of libopus's linear congruential noise generator. */
const nextSeed = (seed: number) => (Math.imul(1664525, seed) + 1013904223) >>> 0;

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** Band `band`'s width in bins of a short block. */
const widthOf = (band: number) =>
	valueAt(celtMode().edges, band + 1) - valueAt(celtMode().edges, band);

/** A channel's energy of band `band` in `energies`; a mono frame takes the louder of both channels' slots. */
function energyOf(
	frame: CollapseFrame,
	energies: Float64Array,
	band: number,
	channel: number,
): number {
	const own = valueAt(energies, channel * 21 + band);
	return frame.channels === 1 ? Math.max(own, valueAt(energies, 21 + band)) : own;
}

/** The level of the noise put into a collapsed short block of band `band` of channel `channel`. */
function noiseLevel(frame: CollapseFrame, band: number, channel: number): number {
	const width = widthOf(band);
	const depth = Math.floor((1 + valueAt(frame.pulses, band)) / width) >> frame.lm;
	const threshold = 0.5 * 2 ** (-0.125 * depth);
	const quietest = Math.min(
		energyOf(frame, frame.previous, band, channel),
		energyOf(frame, frame.beforePrevious, band, channel),
	);
	const difference = Math.max(0, valueAt(frame.energies, channel * 21 + band) - quietest);
	const level = 2 * 2 ** -difference * (frame.lm === 3 ? Math.SQRT2 : 1);
	return Math.min(threshold, level) / Math.sqrt(width << frame.lm);
}

/** Scales `x` to unit norm. */
function renormalise(x: Float64Array): void {
	const energy = x.reduce((sum, value) => sum + value * value, 1e-15);
	const scale = 1 / Math.sqrt(energy);
	for (let i = 0; i < x.length; i++) x[i] = valueAt(x, i) * scale;
}

/** A band of one channel to fill: its bins, which short blocks hold pulses, and the noise level. */
interface CollapsedBand {
	x: Float64Array;
	mask: number;
	level: number;
	width: number;
}

/** Fills each short block of the band without pulses with noise of ± the level, then renormalises; returns the seed after. */
function fillBlocks(band: CollapsedBand, lm: number, seed: number): number {
	const collapsed = Array.from({ length: 1 << lm }, (_, k) => k).filter(
		(k) => !(band.mask & (1 << k)),
	);
	let next = seed;
	for (const k of collapsed) {
		for (let j = 0; j < band.width; j++) {
			next = nextSeed(next);
			band.x[(j << lm) + k] = next & 0x8000 ? band.level : -band.level;
		}
	}
	if (collapsed.length > 0) renormalise(band.x);
	return next;
}

/**
 * Fills each short block of a transient frame's bands that got no pulses with noise at about the
 * level of the frames before, so that a block does not fall silent, as libopus's anti_collapse does.
 * Returns the seed after.
 */
export function antiCollapse(
	spectra: Float64Array[],
	collapse: Uint8Array,
	frame: CollapseFrame,
): number {
	const { edges } = celtMode();
	let seed = frame.seed;
	for (let band = 0; band < frame.end; band++) {
		spectra.forEach((spectrum, channel) => {
			const x = spectrum.subarray(
				valueAt(edges, band) << frame.lm,
				valueAt(edges, band + 1) << frame.lm,
			);
			const mask = valueAt(collapse, band * frame.channels + channel);
			const level = noiseLevel(frame, band, channel);
			seed = fillBlocks({ x, mask, level, width: widthOf(band) }, frame.lm, seed);
		});
	}
	return seed;
}
