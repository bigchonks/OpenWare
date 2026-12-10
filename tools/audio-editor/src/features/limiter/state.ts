import { effectCommand } from "../../model/effect.ts";

/** The gain in dB that keeps a peak of `level` dB at or below `threshold`, bending over `knee` dB below it. */
function limitDb(level: number, threshold: number, knee: number): number {
	const over = level - threshold;
	if (2 * over <= -knee) return 0;
	return 2 * over < knee ? -((over + knee / 2) ** 2) / (2 * knee) : -over;
}
/** The gains in order, each no higher than the one before it moved `share` of the way back to 1. */
function recovering(gains: number[], share: number): number[] {
	let last = 1;
	return gains.map((gain) => {
		last = Math.min(gain, last + (1 - last) * share);
		return last;
	});
}
/** Limiter, which keeps the selection's peaks at the threshold, lowering the gain ahead of each by the lookahead and letting it recover over the release time, then raises the peaks to the make-up target. */
export const limiterCommand = effectCommand({
	id: "effect.limiter",
	name: "Limiter",
	fields: [
		{ arg: "threshold", label: "Threshold (dB)", min: -30, max: 0, step: 0.1, slider: true },
		{
			arg: "makeUpTarget",
			label: "Make-up target (dB)",
			min: -30,
			max: 0,
			step: 0.1,
			slider: true,
		},
		{ arg: "kneeWidth", label: "Knee width (dB)", min: 0, max: 10, step: 0.1, slider: true },
		{ arg: "lookahead", label: "Lookahead (ms)", min: 0, max: 50, step: 0.1, slider: true },
		{ arg: "release", label: "Release (ms)", min: 0, max: 1000, slider: true },
	],
	defaults: { threshold: -5, makeUpTarget: -1, kneeWidth: 2, lookahead: 1, release: 20 },
	process: (channels, settings, rate) => {
		const [threshold, knee] = [Number(settings.threshold), Number(settings.kneeWidth)];
		const length = channels[0]?.length ?? 0;
		const peaks = Array.from({ length }, (_, i) =>
			Math.max(...channels.map((s) => Math.abs(s[i] ?? 0))),
		);
		const needed = peaks.map(
			(peak) => 10 ** (limitDb(20 * Math.log10(peak || 1e-12), threshold, knee) / 20),
		);
		// Going back, the gain falls over the lookahead before each peak; going on, it recovers over the release time.
		const lead = 1 / Math.max(1, (Number(settings.lookahead) * rate) / 1000);
		const recovery = 1 - Math.exp(-1000 / Math.max(1, Number(settings.release) * rate));
		const gains = recovering(recovering(needed.reverse(), lead).reverse(), recovery);
		const makeUp = 10 ** ((Number(settings.makeUpTarget) - threshold) / 20);
		return channels.map((samples) => samples.map((sample, i) => sample * (gains[i] ?? 1) * makeUp));
	},
});
