import { fft } from "../../../shared/fft.ts";
import { windowShape } from "./window-shape.ts";

export interface AnalysisOptions {
	algorithm: string;
	size: number;
	windowFunction: string;
}

const power = (re: Float64Array, im: Float64Array) => re.map((x, i) => x * x + (im[i] ?? 0) ** 2);
function transformed(values: Float64Array, inverse = false): Float64Array {
	const im = new Float64Array(values.length);
	fft(values, im, inverse);
	return inverse ? values.map((x) => x / values.length) : values;
}
const correlation = (exponent: number) => (re: Float64Array, im: Float64Array) =>
	transformed(power(re, im).map((x) => x ** exponent));
function cepstrum(re: Float64Array, im: Float64Array): Float64Array {
	const floor = 1e-20 * re.length * re.length;
	return transformed(
		power(re, im).map((x) => Math.log(Math.max(x, floor))),
		true,
	);
}
const PER_WINDOW: Readonly<Record<string, (re: Float64Array, im: Float64Array) => Float64Array>> = {
	spectrum: power,
	"standard-autocorrelation": correlation(1 / 2),
	"cuberoot-autocorrelation": correlation(1 / 3),
	"enhanced-autocorrelation": correlation(1 / 3),
	cepstrum,
};
/** Enhanced autocorrelation pruning: clip at zero, subtract itself stretched twice, clip. */
function pruned(levels: number[]): number[] {
	const clipped = levels.map((x) => Math.max(0, x));
	const stretched = (i: number) =>
		i % 2 === 0
			? (clipped[i / 2] ?? 0)
			: ((clipped[(i - 1) / 2] ?? 0) + (clipped[(i + 1) / 2] ?? 0)) / 2;
	return clipped.map((x, i) => Math.max(0, x - stretched(i)));
}

function windowSums(samples: Float32Array, options: AnalysisOptions): [Float64Array, number] {
	const { size, algorithm } = options;
	const shape = windowShape(options.windowFunction, size);
	const each = PER_WINDOW[algorithm];
	if (each === undefined)
		throw new Error(`${algorithm} is not an algorithm of Frequency Analysis.`);
	const sums = new Float64Array(size / 2);
	let windows = 0;
	for (let start = 0; start === 0 || start + size <= samples.length; start += size / 2) {
		const re = shape.map((weight, i) => weight * (samples[start + i] ?? 0));
		const im = new Float64Array(size);
		fft(re, im);
		const added = each(re, im);
		for (let i = 0; i < sums.length; i++) sums[i] = (sums[i] ?? 0) + (added[i] ?? 0);
		windows++;
	}
	return [sums, windows];
}

/** Plot of `samples` at `rate`, as Export saves it: frequency (Hz) and level per point; lags are given as frequency. */
export function frequencyAnalysis(
	samples: Float32Array,
	rate: number,
	options: AnalysisOptions,
): [number, number][] {
	const [sums, windows] = windowSums(samples, options);
	const levels = [...sums].map((x) => x / windows);
	if (options.algorithm === "spectrum") {
		const total = windowShape(options.windowFunction, options.size).reduce((a, b) => a + b, 0);
		const scale = total > 0 ? 4 / (total * total) : 1;
		return levels
			.slice(1)
			.map((x, i) => [((i + 1) * rate) / options.size, 10 * Math.log10(x * scale)]);
	}
	const shown = options.algorithm === "enhanced-autocorrelation" ? pruned(levels) : levels;
	return shown
		.slice(1)
		.map((x, i): [number, number] => [rate / (i + 1), x])
		.reverse();
}
