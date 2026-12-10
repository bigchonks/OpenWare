import { effectCommand } from "../../model/effect.ts";

/** The level in dB of a mean square, with a floor for silence. */
const levelDb = (meanSquare: number) => 10 * Math.log10(Math.max(meanSquare, 1e-12));
/** How smoothing over `ms` milliseconds keeps the level before at `rate`: none for 0 ms. */
const keeping = (ms: unknown, rate: number) =>
	Number(ms) > 0 ? Math.exp(-1000 / (Number(ms) * rate)) : 0;
/** The gain in dB that brings `level` towards `threshold` by `ratio` above it, bending over `knee` dB around it. */
function gainDb(level: number, { threshold, ratio, knee }: Record<string, number>): number {
	const over = level - (threshold ?? 0);
	const slope = 1 / (ratio ?? 1) - 1;
	if (2 * over <= -(knee ?? 0)) return 0;
	if (2 * over < (knee ?? 0)) return (slope * (over + (knee ?? 0) / 2) ** 2) / (2 * (knee ?? 1));
	return slope * over;
}
/** Compressor, which lowers the selection's level above the threshold by the ratio, following its RMS level with the attack and release times, looking ahead by the lookahead, then adds the make-up gain. */
export const compressorCommand = effectCommand({
	id: "effect.compressor",
	name: "Compressor",
	fields: [
		{ arg: "threshold", label: "Threshold (dB)", min: -60, max: 0, step: 0.1, slider: true },
		{ arg: "makeUpGain", label: "Make-up gain (dB)", min: -30, max: 30, step: 0.1, slider: true },
		{ arg: "kneeWidth", label: "Knee width (dB)", min: 0, max: 30, step: 0.1, slider: true },
		{ arg: "ratio", label: "Ratio", min: 1, max: 100, step: 0.1, slider: true },
		{ arg: "lookahead", label: "Lookahead (ms)", min: 0, max: 1000, slider: true },
		{ arg: "attack", label: "Attack (ms)", min: 0, max: 200, slider: true },
		{ arg: "release", label: "Release (ms)", min: 0, max: 1000, slider: true },
	],
	defaults: {
		threshold: -10,
		makeUpGain: 0,
		kneeWidth: 5,
		ratio: 10,
		lookahead: 1,
		attack: 30,
		release: 150,
	},
	process: (channels, settings, rate) => {
		const curve = {
			threshold: Number(settings.threshold),
			ratio: Number(settings.ratio),
			knee: Number(settings.kneeWidth),
		};
		const [attack, release] = [keeping(settings.attack, rate), keeping(settings.release, rate)];
		const length = channels[0]?.length ?? 0;
		let meanSquare = 0;
		// The channels are compressed together, following the louder.
		const gains = Float32Array.from({ length }, (_, i) => {
			const square = Math.max(...channels.map((samples) => (samples[i] ?? 0) ** 2));
			const kept = square > meanSquare ? attack : release;
			meanSquare = kept * meanSquare + (1 - kept) * square;
			return 10 ** ((gainDb(levelDb(meanSquare), curve) + Number(settings.makeUpGain)) / 20);
		});
		const ahead = Math.round((Number(settings.lookahead) * rate) / 1000);
		return channels.map((samples) =>
			samples.map((sample, i) => sample * (gains[Math.min(i + ahead, length - 1)] ?? 1)),
		);
	},
});
