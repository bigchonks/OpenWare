import type { Audio } from "./decode.ts";

/** A stretch of time in seconds, or one of the spans the audio specs name. */
export type Span =
	| { start?: number; end?: number }
	| "whole"
	| "middle half"
	| "first 10 %"
	| "last 10 %";

const db = (amplitude: number): number => 20 * Math.log10(amplitude);

export function lengthSeconds(audio: Audio): number {
	return (audio.channels[0]?.length ?? 0) / audio.sampleRate;
}

/** The first and one-past-last sample index of `span`. */
export function sampleRange(audio: Audio, span: Span = "whole"): [number, number] {
	const frames = audio.channels[0]?.length ?? 0;
	const at = (seconds: number) =>
		Math.min(frames, Math.max(0, Math.round(seconds * audio.sampleRate)));
	if (span === "whole") return [0, frames];
	if (span === "middle half") return [Math.round(frames / 4), Math.round((frames * 3) / 4)];
	if (span === "first 10 %") return [0, Math.round(frames / 10)];
	if (span === "last 10 %") return [frames - Math.round(frames / 10), frames];
	return [at(span.start ?? 0), at(span.end ?? frames / audio.sampleRate)];
}

function selected(audio: Audio, channel?: number): Float32Array[] {
	if (channel === undefined) return audio.channels;
	const data = audio.channels[channel];
	if (data === undefined) throw new Error(`the audio has no channel ${channel}`);
	return [data];
}

/** The peak level in dBFS, over every channel unless one is named; -Infinity for digital silence. */
export function peakDb(audio: Audio, span?: Span, channel?: number): number {
	const [from, to] = sampleRange(audio, span);
	let peak = 0;
	for (const data of selected(audio, channel)) {
		for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(data[i] as number));
	}
	return db(peak);
}

/** The RMS level in dBFS over every sample of every channel, unless one is named. */
export function rmsDb(audio: Audio, span?: Span, channel?: number): number {
	const [from, to] = sampleRange(audio, span);
	let sum = 0;
	let count = 0;
	for (const data of selected(audio, channel)) {
		for (let i = from; i < to; i++) sum += (data[i] as number) ** 2;
		count += to - from;
	}
	return count === 0 ? Number.NEGATIVE_INFINITY : 10 * Math.log10(sum / count);
}

/** True when every sample in the span is exactly 0. */
export function isSilent(audio: Audio, span?: Span, channel?: number): boolean {
	return peakDb(audio, span, channel) === Number.NEGATIVE_INFINITY;
}

/** Samples at full scale or beyond, which a file can only hold as clipped. */
export function clippedSamples(audio: Audio): number {
	let count = 0;
	for (const data of audio.channels)
		for (const sample of data) if (Math.abs(sample) >= 0.9999) count++;
	return count;
}

/** The frequency of the first channel from its zero crossings: right for one tone, an average for a sweep. */
export function zeroCrossingFrequency(audio: Audio, span?: Span): number {
	const [from, to] = sampleRange(audio, span);
	const data = audio.channels[0] as Float32Array;
	const crossings: number[] = [];
	for (let i = from + 1; i < to; i++) {
		const [before, after] = [data[i - 1] as number, data[i] as number];
		if (before < 0 !== after < 0) crossings.push(i - 1 + before / (before - after));
	}
	const first = crossings[0];
	const last = crossings.at(-1);
	if (first === undefined || last === undefined || last === first) return 0;
	return ((crossings.length - 1) / 2 / (last - first)) * audio.sampleRate;
}

function segment(audio: Audio, span: Span): Float64Array {
	const [from, to] = sampleRange(audio, span);
	return Float64Array.from((audio.channels[0] as Float32Array).subarray(from, to));
}

function hann(length: number): Float64Array {
	return Float64Array.from(
		{ length },
		(_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (length - 1)),
	);
}

/** Level in dB of one frequency in the first channel, as the amplitude of a sine at that frequency. */
export function componentDb(audio: Audio, frequency: number, span: Span = "middle half"): number {
	const data = segment(audio, span);
	const window = hann(data.length);
	let re = 0;
	let im = 0;
	let gain = 0;
	const step = (2 * Math.PI * frequency) / audio.sampleRate;
	for (let n = 0; n < data.length; n++) {
		const value = (data[n] as number) * (window[n] as number);
		re += value * Math.cos(step * n);
		im -= value * Math.sin(step * n);
		gain += window[n] as number;
	}
	return db((2 * Math.hypot(re, im)) / gain);
}

/** Magnitudes of the first channel's spectrum, Hann windowed and zero padded to a power of 2. */
export function spectrum(
	audio: Audio,
	span: Span = "middle half",
): { binHz: number; magnitudes: Float64Array } {
	const data = segment(audio, span);
	const window = hann(data.length);
	const size = 2 ** Math.ceil(Math.log2(Math.max(2, data.length)));
	const re = new Float64Array(size);
	const im = new Float64Array(size);
	for (let n = 0; n < data.length; n++) re[n] = (data[n] as number) * (window[n] as number);
	fft(re, im);
	const magnitudes = new Float64Array(size / 2);
	for (let k = 0; k < size / 2; k++) magnitudes[k] = Math.hypot(re[k] as number, im[k] as number);
	return { binHz: audio.sampleRate / size, magnitudes };
}

/** The frequency of the strongest peak in the first channel's spectrum. */
export function strongestFrequency(audio: Audio, span: Span = "middle half"): number {
	const { binHz, magnitudes } = spectrum(audio, span);
	let best = 1;
	for (let k = 2; k < magnitudes.length - 1; k++)
		if ((magnitudes[k] as number) > (magnitudes[best] as number)) best = k;
	const [left, mid, right] = [
		magnitudes[best - 1],
		magnitudes[best],
		magnitudes[best + 1],
	] as number[];
	const offset =
		(0.5 * ((left as number) - (right as number))) /
		((left as number) - 2 * (mid as number) + (right as number) || 1);
	return (best + offset) * binHz;
}

/** Energy in dB of the first channel's spectrum between two frequencies. */
export function bandDb(
	audio: Audio,
	lowHz: number,
	highHz: number,
	span: Span = "middle half",
): number {
	const { binHz, magnitudes } = spectrum(audio, span);
	let energy = 0;
	for (let k = Math.ceil(lowHz / binHz); k <= Math.floor(highHz / binHz); k++)
		energy += (magnitudes[k] ?? 0) ** 2;
	return 10 * Math.log10(energy);
}

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array): void {
	const size = re.length;
	for (let i = 1, j = 0; i < size; i++) {
		let bit = size >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			[re[i], re[j]] = [re[j] as number, re[i] as number];
			[im[i], im[j]] = [im[j] as number, im[i] as number];
		}
	}
	for (let length = 2; length <= size; length <<= 1) {
		const angle = (-2 * Math.PI) / length;
		for (let start = 0; start < size; start += length) {
			for (let k = 0; k < length / 2; k++) {
				const [wr, wi] = [Math.cos(angle * k), Math.sin(angle * k)];
				const a = start + k;
				const b = a + length / 2;
				const tr = (re[b] as number) * wr - (im[b] as number) * wi;
				const ti = (re[b] as number) * wi + (im[b] as number) * wr;
				re[b] = (re[a] as number) - tr;
				im[b] = (im[a] as number) - ti;
				re[a] = (re[a] as number) + tr;
				im[a] = (im[a] as number) + ti;
			}
		}
	}
}

/** Normalised correlation of two signals over their common length: 1 is the same, -1 inverted. */
export function correlation(a: Float32Array, b: Float32Array): number {
	const length = Math.min(a.length, b.length);
	let ab = 0;
	let aa = 0;
	let bb = 0;
	for (let i = 0; i < length; i++) {
		ab += (a[i] as number) * (b[i] as number);
		aa += (a[i] as number) ** 2;
		bb += (b[i] as number) ** 2;
	}
	return ab / Math.sqrt(aa * bb);
}

/** True when two signals have the same length and differ by less than `tolerance` at every sample. */
export function sameSamples(a: Float32Array, b: Float32Array, tolerance = 1 / 32768): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const difference = Math.abs((a[i] as number) - (b[i] as number));
		if (Number.isNaN(difference) || difference > tolerance) return false;
	}
	return true;
}

/** The RMS level in dB of the first channel over consecutive windows. */
export function windowLevelsDb(audio: Audio, windowSeconds: number, span?: Span): number[] {
	const [from, to] = sampleRange(audio, span);
	const size = Math.round(windowSeconds * audio.sampleRate);
	if (size < 1) throw new Error(`a window of ${windowSeconds} s holds no sample of this audio`);
	const data = audio.channels[0] as Float32Array;
	const levels: number[] = [];
	for (let start = from; start + size <= to; start += size) {
		let sum = 0;
		for (let i = start; i < start + size; i++) sum += (data[i] as number) ** 2;
		levels.push(10 * Math.log10(sum / size));
	}
	return levels;
}

/** How many times a series of levels rises through its own middle value. */
export function risesThroughMiddle(levels: number[]): number {
	const finite = levels.filter(Number.isFinite);
	const middle = (Math.max(...finite) + Math.min(...finite)) / 2;
	let rises = 0;
	for (let i = 1; i < finite.length; i++) {
		if ((finite[i - 1] as number) < middle && (finite[i] as number) >= middle) rises++;
	}
	return rises;
}

/** The longest run of consecutive samples in the first channel that sit at its peak magnitude. */
export function longestRunAtPeak(audio: Audio): number {
	const data = audio.channels[0] as Float32Array;
	let peak = 0;
	for (const sample of data) peak = Math.max(peak, Math.abs(sample));
	let longest = 0;
	let run = 0;
	for (const sample of data) {
		run = Math.abs(Math.abs(sample) - peak) < 1e-6 ? run + 1 : 0;
		longest = Math.max(longest, run);
	}
	return longest;
}

/** Times in seconds where the first channel rises above `thresholdDb` after at least `gapSeconds` below it. */
export function onsets(audio: Audio, thresholdDb = -30, gapSeconds = 0.05): number[] {
	const data = audio.channels[0] as Float32Array;
	const threshold = 10 ** (thresholdDb / 20);
	const gap = Math.round(gapSeconds * audio.sampleRate);
	const times: number[] = [];
	let quiet = gap;
	for (let i = 0; i < data.length; i++) {
		if (Math.abs(data[i] as number) >= threshold) {
			if (quiet >= gap) times.push(i / audio.sampleRate);
			quiet = 0;
		} else {
			quiet++;
		}
	}
	return times;
}
