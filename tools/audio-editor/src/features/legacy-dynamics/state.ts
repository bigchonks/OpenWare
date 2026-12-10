import type { Command } from "../../model/command.ts";
import { choiceField, effectCommand, sliderField } from "../../model/effect.ts";

const dbToGain = (db: unknown) => 10 ** (Number(db) / 20);
/** The largest sample size across the channels at each sample. */
const peaks = (channels: Float32Array[]) =>
	Float32Array.from(channels[0] ?? [], (_, i) =>
		Math.max(...channels.map((samples) => Math.abs(samples[i] ?? 0))),
	);
/** Each channel scaled so its loudest sample across all of them is at full scale. */
function normalized(channels: Float32Array[]): Float32Array[] {
	const top = peaks(channels).reduce((most, peak) => Math.max(most, peak), 0) || 1;
	return channels.map((samples) => samples.map((sample) => sample / top));
}
/** The level `levels` follows, rising by `attack` and falling by `release` of the way to each sample, in coefficients per sample. */
function followed(levels: Float32Array, attack: number, release: number): Float32Array {
	let level = 0;
	return levels.map((each) => {
		level += (each - level) * (each > level ? attack : release);
		return level;
	});
}
/** The gains that compress each level above `threshold` by `ratio`, holding the last gain while the level is below `floor`. */
function compressionGains(levels: Float32Array, threshold: number, ratio: number, floor: number) {
	let gain = 1;
	return levels.map((level) => {
		if (level >= floor) gain = level > threshold ? (threshold / level) ** (1 - 1 / ratio) : 1;
		return gain;
	});
}
/** Legacy Compressor, which lowers the audio above the threshold by the ratio, following its level over the attack and release times, then normalizes it to 0 dB. */
const legacyCompressorCommand = effectCommand({
	id: "effect.legacy-compressor",
	name: "Legacy Compressor",
	fields: [
		sliderField("threshold", "Threshold (dB)", [-60, -1, 1]),
		sliderField("noiseFloor", "Noise Floor (dB)", [-80, -20, 1]),
		sliderField("ratio", "Ratio", [1.1, 10, 0.1]),
		sliderField("attackTime", "Attack Time (secs)", [0.1, 5, 0.1]),
		sliderField("releaseTime", "Release Time (secs)", [1, 30, 0.1]),
		{ arg: "makeUpGainFor0DbAfterCompressing", label: "Make-up gain for 0 dB after compressing" },
		{ arg: "compressBasedOnPeaks", label: "Compress based on Peaks" },
	],
	defaults: {
		...{ threshold: -12, noiseFloor: -40, ratio: 2, attackTime: 0.2, releaseTime: 1 },
		...{ makeUpGainFor0DbAfterCompressing: true, compressBasedOnPeaks: false },
	},
	process: (channels, settings, rate) => {
		const coefficient = (seconds: unknown) => 1 - Math.exp(-1 / (Number(seconds) * rate));
		// Based on RMS, the level follows the samples' squares, and its square root is the RMS level.
		const rms = !settings.compressBasedOnPeaks;
		const levels = followed(
			peaks(channels).map((peak) => (rms ? peak * peak : peak)),
			coefficient(settings.attackTime),
			coefficient(settings.releaseTime),
		).map((level) => (rms ? Math.sqrt(level) : level));
		const [threshold, floor] = [dbToGain(settings.threshold), dbToGain(settings.noiseFloor)];
		const gains = compressionGains(levels, threshold, Number(settings.ratio), floor);
		const out = channels.map((samples) => samples.map((sample, i) => sample * (gains[i] ?? 1)));
		return settings.makeUpGainFor0DbAfterCompressing ? normalized(out) : out;
	},
});
/** The gains in order, each no more than `step` above the one on either side, so they never rise or fall faster than that. */
function ramped(gains: Float32Array, step: number): Float32Array {
	for (let i = gains.length - 2; i >= 0; i--)
		gains[i] = Math.min(gains[i] ?? 1, (gains[i + 1] ?? 1) + step);
	for (let i = 1; i < gains.length; i++)
		gains[i] = Math.min(gains[i] ?? 1, (gains[i - 1] ?? 1) + step);
	return gains;
}
/** The level a soft limit to `limit` gives a sample of size `size`: unchanged up to half the limit, then bending towards the limit. */
function softLimited(size: number, limit: number): number {
	const knee = limit / 2;
	return size <= knee ? size : knee + (limit - knee) * Math.tanh((size - knee) / (limit - knee));
}
/** The samples kept within `limit` as each Type does: the limits by a gain that changes over `hold` samples, the clips sample by sample. */
function limited(channels: Float32Array[], type: string, limit: number, hold: number) {
	if (type === "hard-clip")
		return channels.map((s) => s.map((x) => Math.max(-limit, Math.min(limit, x))));
	if (type === "soft-clip") return channels.map((s) => s.map((x) => limit * Math.tanh(x / limit)));
	const curve = type === "soft-limit" ? softLimited : Math.min;
	const needed = peaks(channels).map((size) => (size > 0 ? curve(size, limit) / size : 1));
	const gains = ramped(needed, 1 / Math.max(1, hold));
	return channels.map((samples) => samples.map((sample, i) => sample * (gains[i] ?? 1)));
}
/** Legacy Limiter, which raises the audio by the input gains, keeps it within Limit to as its Type does, and optionally raises the limit to 0 dB. */
const legacyLimiterCommand = effectCommand({
	id: "effect.legacy-limiter",
	name: "Legacy Limiter",
	fields: [
		choiceField("type", "Type", ["Soft Limit", "Hard Limit", "Soft Clip", "Hard Clip"]),
		{ arg: "inputGainMonoLeft", label: "Input Gain (dB) mono/Left", min: 0, max: 10, step: 0.1 },
		{ arg: "inputGainRight", label: "Input Gain (dB) Right", min: 0, max: 10, step: 0.1 },
		{ arg: "limitTo", label: "Limit to (dB)", min: -10, max: 0, step: 0.1 },
		{ arg: "hold", label: "Hold (ms)", min: 1, max: 50, step: 0.1 },
		{ arg: "applyMakeUpGain", label: "Apply Make-up Gain" },
	],
	defaults: {
		...{ type: "soft-limit", inputGainMonoLeft: 0, inputGainRight: 0, limitTo: -3, hold: 10 },
		applyMakeUpGain: false,
	},
	process: (channels, settings, rate) => {
		const inputs = [settings.inputGainMonoLeft, settings.inputGainRight].map(dbToGain);
		const raised = channels.map((s, channel) => s.map((x) => x * (inputs[channel] ?? 1)));
		const limit = dbToGain(settings.limitTo);
		const hold = (Number(settings.hold) * rate) / 1000;
		const out = limited(raised, String(settings.type), limit, hold);
		return settings.applyMakeUpGain ? out.map((s) => s.map((x) => x / limit)) : out;
	},
});
export const commands: Command[] = [legacyCompressorCommand, legacyLimiterCommand];
