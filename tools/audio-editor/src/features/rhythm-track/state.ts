import type { Args } from "../../model/command.ts";
import { generatorCommand } from "../../model/generator.ts";

/** Each beat sound: how long it rings, in seconds, and the share of it that is noise rather than tone. */
const SOUNDS: Record<string, number[]> = {
	"metronome-tick": [0.01, 0],
	"ping-short": [0.05, 0],
	"ping-long": [0.4, 0],
	cowbell: [0.2, 0.1],
	"resonant-noise": [0.1, 0.5],
	"noise-click": [0.01, 1],
	"drip-short": [0.03, 0],
	"drip-long": [0.15, 0],
};
/** How far a beat sound falls while it rings: to a thousandth. */
const RING_FALL = Math.log(1000);
/** The level each beat sound starts at. */
const LEVEL = 0.8;
/** The frequency in Hz of a MIDI pitch. */
const pitchHz = (pitch: unknown) => 440 * 2 ** ((Number(pitch) - 69) / 12);
/** The time from the first beat to the end of the last bar, in seconds. */
const barsLength = (settings: Args) =>
	(Number(settings.beatsPerBar) * Number(settings.numberOfBars) * 60) / Number(settings.tempo);
/** Writes a beat sound into `out` from sample `at`, at `hz`, ringing `ring` seconds with a share `noise` of noise. */
function writeBeat(
	out: Float32Array,
	{ at, hz, rate }: Record<"at" | "hz" | "rate", number>,
	[ring = 0, noise = 0]: number[],
): void {
	const length = Math.min(Math.round(ring * rate), out.length - at);
	for (let i = 0; i < length; i++) {
		const tone = Math.cos((2 * Math.PI * hz * i) / rate);
		const sound = (1 - noise) * tone + noise * (Math.random() * 2 - 1);
		out[at + i] = LEVEL * Math.exp((-RING_FALL * i) / (ring * rate)) * sound;
	}
}
/** Rhythm Track, which generates a beat sound on every beat of the bars, the first of each bar at the strong beat's pitch; its Duration follows the bars. */
export const rhythmTrackCommand = generatorCommand({
	id: "generate.rhythm-track",
	name: "Rhythm Track",
	fields: [
		{ arg: "tempo", label: "Tempo (bpm)", min: 30, max: 300, slider: true },
		{ arg: "beatsPerBar", label: "Beats per bar", min: 1, max: 20, step: 1, slider: true },
		{ arg: "swingAmount", label: "Swing amount", min: -1, max: 1, step: 0.01 },
		{ arg: "numberOfBars", label: "Number of bars", min: 1, max: 1000, step: 1 },
		{ arg: "startTimeOffset", label: "Start time offset (seconds)", min: 0, step: 0.001 },
		{
			arg: "beatSound",
			label: "Beat sound",
			options: [
				["metronome-tick", "Metronome Tick"],
				["ping-short", "Ping (short)"],
				["ping-long", "Ping (long)"],
				["cowbell", "Cowbell"],
				["resonant-noise", "Resonant Noise"],
				["noise-click", "Noise Click"],
				["drip-short", "Drip (short)"],
				["drip-long", "Drip (long)"],
			],
		},
		{ arg: "midiPitchOfStrongBeat", label: "MIDI pitch of strong beat", min: 18, max: 116 },
		{ arg: "midiPitchOfWeakBeat", label: "MIDI pitch of weak beat", min: 18, max: 116 },
	],
	defaults: {
		tempo: 120,
		beatsPerBar: 4,
		swingAmount: 0,
		numberOfBars: 16,
		startTimeOffset: 0,
		beatSound: "metronome-tick",
		midiPitchOfStrongBeat: 84,
		midiPitchOfWeakBeat: 80,
	},
	settings: (values) => ({
		...values,
		duration: Number(values.startTimeOffset) + barsLength(values),
	}),
	process: ([silence = new Float32Array()], settings, rate) => {
		const out = silence.slice();
		const [perBar, beat] = [Number(settings.beatsPerBar), 60 / Number(settings.tempo)];
		for (let n = 0; n < perBar * Number(settings.numberOfBars); n++) {
			// Swing moves every second beat by up to a third of a beat.
			const swing = n % 2 === 1 ? (Number(settings.swingAmount) * beat) / 3 : 0;
			const at = Math.round((Number(settings.startTimeOffset) + n * beat + swing) * rate);
			const strong = n % perBar === 0;
			const hz = pitchHz(strong ? settings.midiPitchOfStrongBeat : settings.midiPitchOfWeakBeat);
			writeBeat(out, { at, hz, rate }, SOUNDS[String(settings.beatSound)] ?? []);
		}
		return [out];
	},
});
