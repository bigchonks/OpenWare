import { choiceField, effectCommand, filtered, shelfSection } from "../../model/effect.ts";

const meanSquare = (samples: Float32Array) =>
	samples.reduce((sum, x) => sum + x * x, 0) / Math.max(1, samples.length);
const mean = (values: number[]) => values.reduce((sum, each) => sum + each, 0) / values.length;
/** The loudness in LUFS of a mean power of K-weighted audio. */
const lufs = (power: number) => -0.691 + 10 * Math.log10(power);
/** The second stage of K-weighting: a filter section cutting below 38 Hz. */
function highPass(rate: number): number[] {
	const w = (2 * Math.PI * 38.135) / rate;
	const [alpha, cos] = [Math.sin(w) / (2 * 0.5003), Math.cos(w)];
	const section = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, -2 * cos, 1 - alpha];
	return section.map((each) => each / (1 + alpha));
}
/** The integrated loudness of the channels in LUFS, as EBU R 128 measures it: K-weighted, in 400 ms blocks 100 ms apart, each channel counted `weight` times, gated at -70 LUFS and then 10 LU below the mean. */
function integratedLoudness(channels: Float32Array[], rate: number, weight: number): number {
	const stages = [shelfSection(true, 1681.97, 4, rate), highPass(rate)];
	const weighted = channels.map((samples) => stages.reduce(filtered, samples));
	const [block, step] = [Math.round(0.4 * rate), Math.round(0.1 * rate)];
	const count = Math.max(1, Math.floor(((channels[0]?.length ?? 0) - block) / step) + 1);
	const powers = Array.from({ length: count }, (_, index) =>
		weighted.reduce(
			(sum, s) => sum + weight * meanSquare(s.subarray(index * step, index * step + block)),
			0,
		),
	).filter((power) => lufs(power) > -70);
	const gate = lufs(mean(powers)) - 10;
	return lufs(mean(powers.filter((power) => lufs(power) > gate)));
}
/** Loudness Normalization, which brings each selected track, or each channel on its own, to the target perceived loudness in LUFS or RMS level in dB. */
export const loudnessCommand = effectCommand({
	id: "effect.loudness-normalization",
	name: "Loudness Normalization",
	fields: [
		choiceField("normalize", "Normalize", ["Perceived loudness", "RMS"]),
		{ arg: "target", label: "Target", min: -145, max: 0, step: 0.1 },
		{
			arg: "normalizeStereoChannelsIndependently",
			label: "Normalize stereo channels independently",
		},
		{ arg: "treatMonoAsDualMono", label: "Treat mono as dual-mono (recommended)" },
	],
	defaults: {
		...{ normalize: "perceived-loudness", target: -23 },
		...{ normalizeStereoChannelsIndependently: false, treatMonoAsDualMono: true },
	},
	process: (channels, settings, rate) => {
		const alone = settings.normalizeStereoChannelsIndependently === true;
		const weight = channels.length === 1 && settings.treatMonoAsDualMono ? 2 : 1;
		const level = (group: Float32Array[]) =>
			settings.normalize === "rms"
				? 10 * Math.log10(mean(group.map(meanSquare)))
				: integratedLoudness(group, rate, weight);
		return (alone ? channels.map((samples) => [samples]) : [channels]).flatMap((group) => {
			const db = Number(settings.target) - level(group);
			const gain = Number.isFinite(db) ? 10 ** (db / 20) : 1;
			return group.map((samples) => samples.map((x) => x * gain));
		});
	},
});
