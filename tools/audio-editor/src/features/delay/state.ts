import type { Args } from "../../model/command.ts";
import { choiceField, sliderField } from "../../model/effect.ts";
import { resizingCommand } from "../../model/generator.ts";
import { timeStretch } from "../../shared/time-stretch.ts";

const PITCH_EFFECTS = ["Pitch/Tempo", "Low-quality Pitch Shift", "High-quality Pitch Shift"];
const YES_NO = Object.entries({ true: "Yes", false: "No" });

/** How far after the start each echo comes, in seconds: evenly apart, or closer and closer like a bouncing ball, or the other way round. */
function echoTimes({ delayType, delayTime, numberOfEchoes }: Args): number[] {
	const [delay, count] = [Number(delayTime), Math.round(Number(numberOfEchoes))];
	const gap = (echo: number) =>
		({ "bouncing-ball": count - echo + 1, "reverse-bouncing-ball": echo })[String(delayType)] ??
		count;
	let time = 0;
	return Array.from({ length: count }, (_, i) => {
		time += (delay * gap(i + 1)) / count;
		return time;
	});
}
/** The echo number `echo` of `samples`, its pitch changed by the change per echo that many times, as the pitch change effect does. */
function shifted(samples: Float32Array, echo: number, settings: Args): Float32Array {
	const factor = 2 ** ((Number(settings.pitchChangePerEcho) * echo) / 12);
	if (factor === 1) return samples;
	const tape = settings.pitchChangeEffect === "pitch-tempo";
	return timeStretch(samples, tape ? Math.round(samples.length / factor) : samples.length, factor);
}
/** `samples` with their echoes added, longer to hold the last echo unless the duration may not change. */
function delayed(samples: Float32Array, settings: Args, rate: number): Float32Array {
	const echoes = echoTimes(settings).map((time, i) => ({
		at: Math.round(time * rate),
		gain: 10 ** ((Number(settings.delayLevelPerEcho) * (i + 1)) / 20),
		audio: shifted(samples, i + 1, settings),
	}));
	const longest = Math.max(samples.length, ...echoes.map(({ at, audio }) => at + audio.length));
	const out = new Float32Array(
		String(settings.allowDurationToChange) === "false" ? samples.length : longest,
	);
	out.set(samples.subarray(0, out.length));
	for (const { at, gain, audio } of echoes) {
		audio.subarray(0, Math.max(0, out.length - at)).forEach((sample, i) => {
			out[at + i] = (out[at + i] ?? 0) + sample * gain;
		});
	}
	return out;
}
/** Delay, which adds a series of echoes to the selection, each quieter than the last, and may lengthen it. */
export const delayCommand = resizingCommand({
	id: "effect.delay",
	name: "Delay",
	fields: [
		choiceField("delayType", "Delay type", ["Regular", "Bouncing Ball", "Reverse Bouncing Ball"]),
		sliderField("delayLevelPerEcho", "Delay level per echo (dB)", [-30, 1, 0.1]),
		sliderField("delayTime", "Delay time (seconds)", [0, 5, 0.01]),
		choiceField("pitchChangeEffect", "Pitch change effect", PITCH_EFFECTS),
		sliderField("pitchChangePerEcho", "Pitch change per echo (semitones)", [-2, 2, 0.1]),
		sliderField("numberOfEchoes", "Number of echoes", [1, 30, 1]),
		{ arg: "allowDurationToChange", label: "Allow duration to change", options: YES_NO },
	],
	defaults: {
		...{
			delayType: "regular",
			delayLevelPerEcho: -6,
			delayTime: 0.3,
			pitchChangeEffect: "pitch-tempo",
		},
		...{ pitchChangePerEcho: 0, numberOfEchoes: 5, allowDurationToChange: true },
	},
	process: (channels, settings, rate) =>
		channels.map((samples) => delayed(samples, settings, rate)),
});
