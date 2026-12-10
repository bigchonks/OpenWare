import type { AudioSpectrogramSettings } from "@openware/tool-sdk/headless";
import { fft } from "../../../shared/fft.ts";
import { valueBetween } from "./value-between.ts";
import { windowShape } from "./window-shape.ts";

/** What a frame's spectrum depends on in Spectrogram Settings. */
export type FrameSettings = Pick<
	AudioSpectrogramSettings,
	"algorithm" | "windowSize" | "windowType" | "zeroPaddingFactor"
>;

/** The spectrum of `samples` weighted by `shape` from `from`, padded with zeros to `size`. */
function transform(samples: Float32Array, from: number, shape: Float64Array, size: number) {
	const [re, im] = [new Float64Array(size), new Float64Array(size)];
	shape.forEach((weight, i) => {
		re[i] = weight * (samples[from + i] ?? 0);
	});
	fft(re, im);
	return { re, im };
}

/** `power` moved, bin by bin, to the frequency each bin's phase change across the window says it holds, which sharpens tones. */
function reassigned(
	power: Float64Array,
	spectrum: ReturnType<typeof transform>,
	slope: typeof spectrum,
) {
	const out = new Float64Array(power.length);
	power.forEach((value, k) => {
		const bin = Math.round(k - binTurn(k, spectrum, slope));
		if (bin >= 0 && bin < out.length) out[bin] = (out[bin] ?? 0) + value;
	});
	return out;
}
/** How many bins below bin `k` its phase change across the window, from `spectrum` and the spectrum weighted by the window's `slope`, says its frequency lies. */
function binTurn(k: number, spectrum: ReturnType<typeof transform>, slope: typeof spectrum) {
	const [re = 0, im = 0, slopeRe = 0, slopeIm = 0] = [
		spectrum.re[k],
		spectrum.im[k],
		slope.re[k],
		slope.im[k],
	];
	const turn = (slopeIm * re - slopeRe * im) / (re * re + im * im || 1);
	return (turn * spectrum.re.length) / (2 * Math.PI);
}

/** The enhanced autocorrelation of `power`, the spectrum of `size` samples, read back by bin: a bin holds the period of its frequency. */
function enhancedAutocorrelation(power: Float64Array, size: number): Float64Array {
	const re = new Float64Array(size).map((_, i) => Math.cbrt(power[Math.min(i, size - i)] ?? 0));
	const im = new Float64Array(size);
	fft(re, im, true);
	const clipped = re.map((value) => Math.max(0, value / size));
	const enhanced = (at: number) =>
		Math.max(0, valueBetween(clipped, at) - valueBetween(clipped, at / 2));
	return power.map((_, k) => (k > 1 ? enhanced(size / k) : 0));
}

/** The power of each bin of the frame of `samples` from `from`, weighted by the window `shape`, times `gain`, as the algorithm of `settings` gives it; Reassignment also weighs it by the window's `slope`. */
function powerFrom(
	samples: Float32Array,
	from: number,
	[shape, slope]: [Float64Array, Float64Array],
	settings: FrameSettings & { gain: number },
) {
	const size = settings.windowSize * settings.zeroPaddingFactor;
	const spectrum = transform(samples, from, shape, size);
	const power = new Float64Array(size / 2 + 1).map(
		(_, k) => settings.gain * ((spectrum.re[k] ?? 0) ** 2 + (spectrum.im[k] ?? 0) ** 2),
	);
	if (settings.algorithm === "reassignment")
		return reassigned(power, spectrum, transform(samples, from, slope, size));
	return settings.algorithm === "pitch-eac" ? enhancedAutocorrelation(power, size) : power;
}

/** The power of each frequency bin of `samples` around each of `centres`, averaged, as the algorithm of `settings` gives it: 1 at a full-scale sine's peak for Frequencies and Reassignment. */
export function framePower(samples: Float32Array, centres: number[], settings: FrameSettings) {
	const shape = windowShape(settings.windowType, settings.windowSize);
	const slope = shape.map((_, i) => ((shape[i + 1] ?? 0) - (shape[i - 1] ?? 0)) / 2);
	const gain = (2 / shape.reduce((sum, weight) => sum + weight, 0)) ** 2 / centres.length;
	const total = new Float64Array((settings.windowSize * settings.zeroPaddingFactor) / 2 + 1);
	for (const centre of centres) {
		const from = Math.round(centre - settings.windowSize / 2);
		powerFrom(samples, from, [shape, slope], { ...settings, gain }).forEach((value, k) => {
			total[k] = (total[k] ?? 0) + value;
		});
	}
	return total;
}
