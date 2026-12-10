import { effectCommand } from "../../model/effect.ts";

/** The largest sample size in the channels. */
const peakOf = (channels: Float32Array[]) =>
	channels.reduce((peak, samples) => samples.reduce((p, s) => Math.max(p, Math.abs(s)), peak), 0);
/** The samples moved so that their average is 0.0. */
function centred(samples: Float32Array): Float32Array {
	const mean = samples.reduce((sum, sample) => sum + sample, 0) / Math.max(1, samples.length);
	return samples.map((sample) => sample - mean);
}
/** The channels scaled together so that their peak is `target`; silence stays as it is. */
function scaled(channels: Float32Array[], target: number): Float32Array[] {
	const peak = peakOf(channels);
	return peak > 0 ? channels.map((samples) => samples.map((s) => (s * target) / peak)) : channels;
}
/** Normalize, which removes DC offset and scales the selection so that its peak reaches a level. */
export const normalizeCommand = effectCommand({
	id: "effect.normalize",
	name: "Normalize",
	fields: [
		{ arg: "removeDcOffset", label: "Remove DC offset (center on 0.0 vertically)" },
		{ arg: "normalizePeakAmplitude", label: "Normalize peak amplitude to" },
		{ arg: "peakAmplitude", label: "Peak amplitude (dB)", min: -145, max: 0, step: 0.1 },
		{
			arg: "normalizeStereoChannelsIndependently",
			label: "Normalize stereo channels independently",
		},
	],
	defaults: {
		removeDcOffset: true,
		normalizePeakAmplitude: true,
		peakAmplitude: -1,
		normalizeStereoChannelsIndependently: false,
	},
	process: (channels, settings) => {
		const level = channels.map((samples) => (settings.removeDcOffset ? centred(samples) : samples));
		if (!settings.normalizePeakAmplitude) return level;
		const target = 10 ** (Number(settings.peakAmplitude) / 20);
		if (!settings.normalizeStereoChannelsIndependently) return scaled(level, target);
		return level.flatMap((samples) => scaled([samples], target));
	},
});
