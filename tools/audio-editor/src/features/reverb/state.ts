import type { Args } from "../../model/command.ts";
import { effectCommand, filtered, shelfSection, sliderField } from "../../model/effect.ts";

/** Freeverb's comb and all-pass filter lengths at 44,100 Hz, in samples, and how many longer the right channel's are at full Stereo Width. */
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALL_PASSES = [556, 441, 341, 225];
const SPREAD = 23;
/** The echoes of `input` every `length` samples, each fed back by `feedback` through a low-pass that `damping` closes. */
function comb(input: Float32Array, length: number, feedback: number, damping: number) {
	const [loop, out] = [new Float32Array(input.length), new Float32Array(input.length)];
	let low = 0;
	input.forEach((x, i) => {
		out[i] = loop[i - length] ?? 0;
		low = (out[i] ?? 0) * (1 - damping) + low * damping;
		loop[i] = x + low * feedback;
	});
	return out;
}
/** `input` through an all-pass filter `length` samples long, which smears it in time without colouring it. */
function allPass(input: Float32Array, length: number) {
	const loop = new Float32Array(input.length);
	return input.map((x, i) => {
		const delayed = loop[i - length] ?? 0;
		loop[i] = x + delayed / 2;
		return delayed - x;
	});
}
/** The reverberation of the `index`th channel: its pre-delayed audio, with Tone Low and Tone High below 100 % turning down its lows and highs by shelves, through parallel damped combs, then all-passes in series, as Freeverb makes it. */
function reverberation(samples: Float32Array, settings: Args, rate: number, index: number) {
	const share = (arg: string) => Number(settings[arg]) / 100;
	const [scale, spread] = [(rate / 44100) * (0.1 + 0.9 * share("roomSize")), index * SPREAD];
	const lengthOf = (length: number) => Math.round((length + spread * share("stereoWidth")) * scale);
	const by = Math.round((Number(settings.preDelay) * rate) / 1000);
	const delayed = Float32Array.from(samples, (_, i) => samples[i - by] ?? 0);
	const shelf = (high: boolean, tone: string) =>
		shelfSection(high, high ? 4000 : 250, 30 * share(tone) - 30, rate);
	const input = [shelf(false, "toneLow"), shelf(true, "toneHigh")].reduce(filtered, delayed);
	const feedback = 1 - 0.7 * (0.02 / 0.7) ** share("reverberance");
	const damping = 0.2 + 0.3 * share("damping");
	const combs = COMBS.map((length) => comb(input, lengthOf(length), feedback, damping));
	const summed = input.map((_, i) => combs.reduce((sum, each) => sum + (each[i] ?? 0), 0));
	const wet = ALL_PASSES.reduce((out, length) => allPass(out, lengthOf(length)), summed);
	return wet.map((x) => x * 0.015 * 10 ** (Number(settings.wetGain) / 20));
}
/** Reverb's numeric settings in the order of its dialog, as its factory presets list them. */
const ROOM_SETTINGS = ["roomSize", "preDelay", "reverberance", "damping", "toneLow", "toneHigh"];
const MIX_SETTINGS = ["wetGain", "dryGain", "stereoWidth"];
/** A factory preset with `values` for the numeric settings in their order, and Wet Only off. */
function room(...values: number[]): Args {
	const names = [...ROOM_SETTINGS, ...MIX_SETTINGS];
	const settings = Object.fromEntries(names.map((name, i) => [name, values[i]]));
	return { ...settings, wetOnly: false };
}
/** Reverb, which adds the reverberation of a room to the selected audio, ending with the selection. */
export const reverbCommand = effectCommand({
	id: "effect.reverb",
	name: "Reverb",
	fields: [
		sliderField("roomSize", "Room Size (%)", [0, 100, 1]),
		sliderField("preDelay", "Pre-delay (ms)", [0, 200, 1]),
		sliderField("reverberance", "Reverberance (%)", [0, 100, 1]),
		sliderField("damping", "Damping (%)", [0, 100, 1]),
		sliderField("toneLow", "Tone Low (%)", [0, 100, 1]),
		sliderField("toneHigh", "Tone High (%)", [0, 100, 1]),
		sliderField("wetGain", "Wet Gain (dB)", [-20, 10, 0.1]),
		sliderField("dryGain", "Dry Gain (dB)", [-20, 10, 0.1]),
		sliderField("stereoWidth", "Stereo Width (%)", [0, 100, 1]),
		{ arg: "wetOnly", label: "Wet Only" },
	],
	defaults: {
		...{ roomSize: 75, preDelay: 10, reverberance: 50, damping: 50, toneLow: 100 },
		...{ toneHigh: 100, wetGain: -1, dryGain: -1, stereoWidth: 100, wetOnly: false },
	},
	factoryPresets: {
		"Vocal I": room(70, 20, 40, 99, 100, 50, -12, 0, 70),
		"Vocal II": room(50, 0, 50, 99, 50, 100, -1, -1, 70),
		Bathroom: room(16, 8, 80, 0, 0, 100, -6, 0, 100),
		"Small Room Bright": room(30, 10, 50, 50, 50, 100, -1, -1, 100),
		"Small Room Dark": room(30, 10, 50, 50, 100, 0, -1, -1, 100),
		"Medium Room": room(75, 10, 40, 50, 100, 70, -1, -1, 70),
		"Large Room": room(85, 10, 40, 50, 100, 80, 0, -6, 90),
		"Church Hall": room(90, 32, 60, 50, 100, 50, 0, -12, 100),
		Cathedral: room(90, 16, 90, 50, 100, 0, 0, -20, 100),
	},
	process: (channels, settings, rate) =>
		channels.map((samples, index) => {
			const wet = reverberation(samples, settings, rate, index);
			const dry = settings.wetOnly === true ? 0 : 10 ** (Number(settings.dryGain) / 20);
			return samples.map((x, i) => x * dry + (wet[i] ?? 0));
		}),
});
