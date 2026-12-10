import type { Args } from "../../model/command.ts";
import { effectCommand } from "../../model/effect.ts";
import { fft } from "../../shared/fft.ts";

/** The curve's gain in dB at `frequency`: linear over log frequency, flat beyond the ends. */
export function curveGain(points: readonly CurvePoint[], frequency: number): number {
	const sorted = [...points].sort((a, b) => a.frequency - b.frequency);
	const after = sorted.findIndex((point) => point.frequency >= frequency);
	const [low, high] = [sorted[after - 1], sorted[after]];
	if (high === undefined) return sorted.at(-1)?.gain ?? 0;
	if (low === undefined || high.frequency === low.frequency) return high.gain;
	const share = Math.log(frequency / low.frequency) / Math.log(high.frequency / low.frequency);
	return low.gain + share * (high.gain - low.gain);
}

const SIZE = 16384;
const TAPS = 4095;

type Spectrum = [Float64Array, Float64Array];

function kernel(gainDb: (hz: number) => number, rate: number): Spectrum {
	const re = new Float64Array(SIZE);
	for (let k = 0; k <= SIZE / 2; k++) {
		const gain = 10 ** (gainDb((k * rate) / SIZE) / 20);
		[re[k], re[(SIZE - k) % SIZE]] = [gain, gain];
	}
	const im = new Float64Array(SIZE);
	fft(re, im, true);
	const half = (TAPS - 1) / 2;
	const taps = new Float64Array(SIZE);
	for (let i = -half; i <= half; i++) {
		const window = 0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1));
		taps[i + half] = ((re[(i + SIZE) % SIZE] ?? 0) / SIZE) * window;
	}
	const tapsIm = new Float64Array(SIZE);
	fft(taps, tapsIm);
	return [taps, tapsIm];
}

function multiply([re, im]: Spectrum, [kre, kim]: Spectrum): void {
	for (let k = 0; k < SIZE; k++) {
		const [a, b, c, d] = [re[k] ?? 0, im[k] ?? 0, kre[k] ?? 0, kim[k] ?? 0];
		[re[k], im[k]] = [a * c - b * d, a * d + b * c];
	}
}

function addBlock(out: Float64Array, input: Float32Array, start: number, spectrum: Spectrum) {
	const re = new Float64Array(SIZE);
	const im = new Float64Array(SIZE);
	re.set(input.subarray(start, start + SIZE - TAPS + 1));
	fft(re, im);
	multiply([re, im], spectrum);
	fft(re, im, true);
	for (let i = 0; i < SIZE && start + i < out.length; i++)
		out[start + i] = (out[start + i] ?? 0) + (re[i] ?? 0) / SIZE;
}

function curveFiltered(
	input: Float32Array,
	gainDb: (hz: number) => number,
	rate: number,
): Float32Array {
	const spectrum = kernel(gainDb, rate);
	const out = new Float64Array(input.length + TAPS);
	for (let start = 0; start < input.length; start += SIZE - TAPS + 1)
		addBlock(out, input, start, spectrum);
	const delay = (TAPS - 1) / 2;
	return Float32Array.from({ length: input.length }, (_, i) => out[i + delay] ?? 0);
}

export interface CurvePoint {
	frequency: number;
	gain: number;
}

export const pointsOf = (points: unknown): CurvePoint[] =>
	(Array.isArray(points) ? points : []).map((point: Readonly<Record<string, unknown>>) => ({
		frequency: Number(point.frequency),
		gain: Number(point.gain),
	}));

const curve = (...pairs: [number, number][]) => ({
	points: pairs.map(([frequency, gain]) => ({ frequency, gain })),
});

export const filterCurveCommand = effectCommand({
	id: "effect.filter-curve",
	name: "Filter Curve EQ",
	fields: [],
	settings: (typed: Args) => ({ points: pointsOf(typed.points) }),
	factoryPresets: {
		"100Hz Rumble": curve([50, -30], [100, 0]),
		"AM Radio": curve([100, -30], [200, 0], [4000, 0], [6000, -30]),
		"Bass Boost": curve([100, 9], [500, 0]),
		"Bass Cut": curve([100, -9], [500, 0]),
		"Low rolloff for speech": curve([50, -30], [150, 0]),
		Telephone: curve([200, -30], [300, 0], [3000, 0], [4000, -30]),
		"Treble Boost": curve([2000, 0], [8000, 9]),
		"Treble Cut": curve([2000, 0], [8000, -9]),
		"Walkie-talkie": curve([400, -30], [600, 0], [2500, 0], [3500, -30]),
	},
	refusal: ({ points }) =>
		pointsOf(points).every(({ frequency, gain }) => frequency > 0 && Number.isFinite(gain))
			? undefined
			: "Give every point a frequency above 0 Hz and a gain.",
	process: (channels, { points }, rate) => {
		const shape = pointsOf(points);
		if (shape.every(({ gain }) => gain === 0)) return channels;
		return channels.map((samples) => curveFiltered(samples, (hz) => curveGain(shape, hz), rate));
	},
});
