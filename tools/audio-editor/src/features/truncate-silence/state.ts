import { resizingCommand } from "../../model/generator.ts";

/** The runs of samples, each its first index and the index after its last, where every channel is quieter than `level` for at least `shortest` samples. */
function silences(channels: Float32Array[], level: number, shortest: number): number[][] {
	const runs: number[][] = [];
	const length = channels[0]?.length ?? 0;
	let start = 0;
	for (let i = 0; i <= length; i++) {
		const quiet = i < length && channels.every((samples) => Math.abs(samples[i] ?? 0) < level);
		if (quiet) continue;
		if (i - start >= shortest) runs.push([start, i]);
		start = i + 1;
	}
	return runs;
}
/** The samples without those from index `from` up to `to`. */
function without(samples: Float32Array, from: number, to: number): Float32Array {
	const out = new Float32Array(samples.length - (to - from));
	out.set(samples.subarray(0, from));
	out.set(samples.subarray(to), from);
	return out;
}
/** Truncate Silence, which shortens the silent stretches in the selection: to a length, or by compressing what is longer than the shortest acted on. */
export const truncateSilenceCommand = resizingCommand({
	id: "effect.truncate-silence",
	name: "Truncate Silence",
	fields: [
		{ arg: "threshold", label: "Threshold (dB)", min: -80, max: -20, step: 0.1 },
		{ arg: "duration", label: "Duration (seconds)", min: 0.1, max: 10000, step: 0.001 },
		{
			arg: "action",
			label: "Action",
			options: [
				["truncate", "Truncate Detected Silence"],
				["compress", "Compress Excess Silence"],
			],
		},
		{ arg: "truncateTo", label: "Truncate to (seconds)", min: 0, max: 10000, step: 0.001 },
		{ arg: "compressTo", label: "Compress to (%)", min: 0, max: 99.9, step: 0.1 },
		{ arg: "truncateTracksIndependently", label: "Truncate tracks independently" },
	],
	defaults: {
		threshold: -20,
		duration: 0.5,
		action: "truncate",
		truncateTo: 0.5,
		compressTo: 50,
		truncateTracksIndependently: false,
	},
	// While the tracks are not truncated independently, only silence common to all of them counts.
	together: (settings) => !settings.truncateTracksIndependently,
	process: (channels, settings, rate) => {
		const shortest = Math.round(Number(settings.duration) * rate);
		const kept = (run: number) =>
			settings.action === "compress"
				? shortest + ((run - shortest) * Number(settings.compressTo)) / 100
				: Math.min(run, Number(settings.truncateTo) * rate);
		const runs = silences(channels, 10 ** (Number(settings.threshold) / 20), shortest);
		// Each silence loses samples from its middle, the latest first so that earlier ones stay in place.
		return runs.reverse().reduce((out, [start = 0, end = 0]) => {
			const keep = Math.round(kept(end - start));
			const [from, to] = [start + Math.ceil(keep / 2), end - Math.floor(keep / 2)];
			return out.map((samples) => without(samples, from, to));
		}, channels);
	},
});
