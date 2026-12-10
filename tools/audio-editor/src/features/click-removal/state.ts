import { effectCommand, sliderField } from "../../model/effect.ts";

/** How many samples around each the level a click stands out from is measured over. */
const SPAN = 2048;
/** The running sums of the squares of the samples, from 0 before the first. */
function squareSums(samples: Float32Array): Float64Array {
	const sums = new Float64Array(samples.length + 1);
	samples.forEach((x, i) => {
		sums[i + 1] = (sums[i] ?? 0) + x * x;
	});
	return sums;
}
/** The mean square of the samples from `from` to before `to`, from their running square sums. */
const meanSquare = (sums: Float64Array, from: number, to: number) =>
	((sums[to] ?? 0) - (sums[from] ?? 0)) / Math.max(1, to - from);
/** The samples from `first` to before `end` redrawn on the line between the samples on each side. */
function bridged(out: Float32Array, first: number, end: number): void {
	const [before, after] = [out[first - 1] ?? 0, out[end] ?? 0];
	for (let j = first; j < end; j++)
		out[j] = before + ((after - before) * (j - first + 1)) / (end - first + 1);
}
/** Bridges a run of loud windows that spans from `first` to before `end` when it is at most twice the window wide; -1, for no run open. */
function closed(out: Float32Array, [first = -1, end = 0]: number[], width: number): number {
	if (first >= 0 && end - first <= 2 * width) bridged(out, first, end);
	return -1;
}
/** Bridges each click in `out` found by windows `width` samples wide whose mean square is above `limit` at their start. */
function removed(out: Float32Array, width: number, limit: (i: number) => number): void {
	const sums = squareSums(out);
	let first = -1;
	for (let i = 0; i + width <= out.length; i++) {
		if (meanSquare(sums, i, i + width) > limit(i + width / 2)) first = first < 0 ? i : first;
		else first = closed(out, [first, i - 1 + width], width);
	}
}
/** Click Removal, which finds short runs of samples far louder than the audio around them, up to Max Spike Width wide, and redraws each as a line between its neighbours. */
export const clickRemovalCommand = effectCommand({
	id: "effect.click-removal",
	name: "Click Removal",
	fields: [
		sliderField("threshold", "Threshold (lower is more sensitive)", [0, 900, 1]),
		sliderField("maxSpikeWidth", "Max Spike Width (higher is more sensitive)", [0, 40, 1]),
	],
	defaults: { threshold: 200, maxSpikeWidth: 20 },
	process: (channels, settings) =>
		channels.map((samples) => {
			const around = squareSums(samples);
			// A window counts as a click while its mean square is above Threshold / 50 times the level around it.
			const ratio = Number(settings.threshold) / 50;
			const limit = (i: number) => {
				const [from, to] = [Math.round(i) - SPAN / 2, Math.round(i) + SPAN / 2];
				return ratio * meanSquare(around, Math.max(0, from), Math.min(samples.length, to));
			};
			const out = samples.slice();
			for (let width = 1; width <= Number(settings.maxSpikeWidth); width *= 2)
				removed(out, width, limit);
			return out;
		}),
});
