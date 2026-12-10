import { effectCommand, sliderField } from "../../model/effect.ts";

const REDUCE = "Reduce amplitude to allow for restored peaks (dB)";

/** Where the run of samples at or above `limit` in size that starts at `first` ends. */
function runEnd(samples: Float32Array, first: number, limit: number): number {
	let end = first;
	while (end < samples.length && Math.abs(samples[end] ?? 0) >= limit) end++;
	return end;
}
/** The samples from `first` to before `end` of `out` redrawn on a parabola that leaves and meets the audio on each side at its slope there. */
function redrawn(out: Float32Array, first: number, end: number): void {
	const level = (index: number) => out[Math.min(Math.max(index, 0), out.length - 1)] ?? 0;
	const [before, after, span] = [level(first - 1), level(end), end - first + 1];
	const bulge = ((before - level(first - 2) - (level(end + 1) - after)) * span) / 2;
	for (let i = first; i < end; i++) {
		const t = (i - first + 1) / span;
		out[i] = before + (after - before) * t + bulge * t * (1 - t);
	}
}
/** The samples scaled by `gain`, with each run of samples at or above `limit` in size rebuilt from the audio on each side. */
function fixed(samples: Float32Array, limit: number, gain: number): Float32Array {
	const out = samples.map((sample) => sample * gain);
	for (let first = 0; first < samples.length; first++) {
		const end = runEnd(samples, first, limit);
		if (end > first) redrawn(out, first, end);
		first = end;
	}
	return out;
}
/** Clip Fix, which lowers the selection to leave room and rebuilds its clipped peaks from the audio around them. */
export const clipFixCommand = effectCommand({
	id: "effect.clip-fix",
	name: "Clip Fix",
	fields: [
		sliderField("thresholdOfClipping", "Threshold of Clipping (%)", [0, 100, 0.1]),
		sliderField("reduceAmplitudeToAllowForRestoredPeaks", REDUCE, [-30, 0, 0.1]),
	],
	defaults: { thresholdOfClipping: 95, reduceAmplitudeToAllowForRestoredPeaks: -9 },
	process: (channels, settings) =>
		channels.map((samples) => {
			const peak = samples.reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
			const limit = Math.max((peak * Number(settings.thresholdOfClipping)) / 100, Number.MIN_VALUE);
			return fixed(
				samples,
				limit,
				10 ** (Number(settings.reduceAmplitudeToAllowForRestoredPeaks) / 20),
			);
		}),
});
