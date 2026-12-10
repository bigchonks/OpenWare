import type { AudioAnalysis } from "@openware/tool-sdk/headless";
import type { Args, Command } from "../../model/command.ts";
import {
	choiceField,
	effectCommand,
	filtered,
	noAudioMessage,
	setNotice,
	shelfSection,
	sliderField,
} from "../../model/effect.ts";
import { project } from "../../model/project.ts";

/** How long each stretch the gate measures the level of lasts, in seconds. */
const BLOCK = 0.01;
const dbToGain = (db: unknown) => 10 ** (Number(db) / 20);
/** Whether each sample's stretch of the channels is at or above `threshold` in RMS, on the loudest channel. */
function loud(channels: Float32Array[], threshold: number, block: number): boolean[] {
	const length = channels[0]?.length ?? 0;
	const levels = Array.from({ length: Math.ceil(length / block) }, (_, index) => {
		const rms = channels.map((samples) => {
			const part = samples.subarray(index * block, (index + 1) * block);
			return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / Math.max(1, part.length));
		});
		return Math.max(...rms) >= threshold;
	});
	return Array.from({ length }, (_, i) => levels[Math.floor(i / block)] ?? false);
}
/** The gain of each sample: 1 while loud and for `hold` samples after, else `floor`. */
function heldGains(open: boolean[], floor: number, hold: number): Float32Array {
	let last = Number.NEGATIVE_INFINITY;
	return Float32Array.from(open, (isOpen, i) => {
		if (isOpen) last = i;
		return i - last <= hold ? 1 : floor;
	});
}
/** `gains` opened by at most `up` a sample ahead of each rise and closed by at most `down` a sample after each fall. */
function eased(gains: Float32Array, up: number, down: number): Float32Array {
	for (let i = gains.length - 2; i >= 0; i--)
		gains[i] = Math.max(gains[i] ?? 0, (gains[i + 1] ?? 0) - up);
	for (let i = 1; i < gains.length; i++)
		gains[i] = Math.max(gains[i] ?? 0, (gains[i - 1] ?? 0) - down);
	return gains;
}
/** The channels gated together: the part of each above Gate frequencies above lowered while that part is quiet. */
function gated(channels: Float32Array[], settings: Args, rate: number): Float32Array[] {
	const above = Number(settings.gateFrequenciesAbove) * 1000;
	const cut = shelfSection(true, above, -100, rate);
	const lows = channels.map((samples) =>
		above > 0 ? filtered(samples, cut) : samples.map(() => 0),
	);
	const highs = channels.map((samples, c) => samples.map((x, i) => x - (lows[c]?.[i] ?? 0)));
	const open = loud(highs, dbToGain(settings.gateThreshold), Math.round(BLOCK * rate));
	const [floor, samples] = [
		dbToGain(settings.levelReduction),
		(ms: unknown) => (Number(ms) * rate) / 1000,
	];
	// The gate opens over the attack time ahead of the sound and closes over the decay time after the hold.
	const step = (ms: unknown) => (1 - floor) / Math.max(1, samples(ms));
	const held = heldGains(open, floor, samples(settings.hold));
	const gains = eased(held, step(settings.attack), step(settings.decay));
	return highs.map((high, c) => high.map((x, i) => x * (gains[i] ?? 1) + (lows[c]?.[i] ?? 0)));
}
const gate = effectCommand({
	id: "effect.noise-gate",
	name: "Noise Gate",
	fields: [
		choiceField("selectFunction", "Select Function", ["Gate", "Analyze Noise Level"]),
		choiceField("stereoLinking", "Stereo Linking", ["Link Stereo Tracks", "Don't Link Stereo"]),
		sliderField("gateThreshold", "Gate threshold (dB)", [-96, -6, 0.1]),
		sliderField("gateFrequenciesAbove", "Gate frequencies above (kHz)", [0, 10, 0.1]),
		sliderField("levelReduction", "Level reduction (dB)", [-100, 0, 0.1]),
		sliderField("attack", "Attack (ms)", [1, 1000, 1]),
		sliderField("hold", "Hold (ms)", [0, 2000, 1]),
		sliderField("decay", "Decay (ms)", [10, 4000, 1]),
	],
	defaults: {
		...{ selectFunction: "gate", stereoLinking: "link-stereo-tracks", gateThreshold: -40 },
		...{ gateFrequenciesAbove: 0, levelReduction: -24, attack: 10, hold: 50, decay: 100 },
	},
	process: (channels, settings, rate) =>
		settings.stereoLinking === "dont-link-stereo"
			? channels.flatMap((samples) => gated([samples], settings, rate))
			: gated(channels, settings, rate),
});
/** The selected audio's peak level, as Analyze Noise Level reports it, with a threshold just above it to gate it away. */
function noiseLevel(): AudioAnalysis {
	const { start, end } = project.selection;
	const parts = project.tracks
		.filter((track) => track.selected)
		.flatMap(({ channels, sampleRate }) =>
			channels.map((s) => s.subarray(Math.round(start * sampleRate), Math.round(end * sampleRate))),
		);
	if (end <= start || parts.length === 0) throw new Error(noAudioMessage("Noise Gate"));
	const peak = parts.reduce((top, s) => s.reduce((most, x) => Math.max(most, Math.abs(x)), top), 0);
	const db = 20 * Math.log10(peak || 1e-5);
	const message = `Peak based on the selection: ${db.toFixed(1)} dB\nSuggested Threshold Setting: ${Math.min(-6, db + 1).toFixed(1)} dB`;
	setNotice({ title: "Noise Gate", text: message });
	return { message };
}
/** Noise Gate, which lowers the selected audio by the level reduction while it is below the threshold, or with Analyze Noise Level reports the selection's noise level instead. */
export const noiseGateCommand: Command = {
	...gate,
	run: (args) => (args.selectFunction === "analyze-noise-level" ? noiseLevel() : gate.run(args)),
};
