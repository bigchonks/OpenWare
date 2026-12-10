import type { Args } from "../../model/command.ts";
import { sliderField } from "../../model/effect.ts";
import { resizingCommand } from "../../model/generator.ts";
import { timeStretch } from "../../shared/time-stretch.ts";

/** How long each piece is that the selection is stretched in, at the tempo and pitch of its middle, in seconds. */
const PIECE = 0.2;
/** How much audio after a piece it is stretched with, so its end continues into the next, in samples. */
const OVERLAP = 4096;
const PITCHES = ["initial", "final"].map((edge) => [
	`${edge}PitchShift`,
	`${edge}PitchShiftPercent`,
]);
/** The pitch shift in semitones that `typed` gives for a pair of semitones and percent settings, from the one typed. */
function semitones(typed: Args, [shift = "", percent = ""]: string[]): number {
	if (typed[shift] === undefined && typed[percent] !== undefined)
		return 12 * Math.log2(1 + Number(typed[percent]) / 100);
	return Number(typed[shift] ?? 0);
}
/** The audio of each piece stretched to the tempo and pitch the settings slide to at its middle, joined end to end. */
function slid(samples: Float32Array, settings: Args, rate: number): Float32Array {
	const step = Math.round(PIECE * rate);
	const count = Math.max(1, Math.ceil(samples.length / step));
	const at = (start: string, end: string, share: number) =>
		Number(settings[start]) + (Number(settings[end]) - Number(settings[start])) * share;
	const pieces = Array.from({ length: count }, (_, index) => {
		const share = (index + 0.5) / count;
		const tempo = 1 + at("initialTempoChange", "finalTempoChange", share) / 100;
		const pitch = 2 ** (at("initialPitchShift", "finalPitchShift", share) / 12);
		const [first, end] = [index * step, Math.min(samples.length, (index + 1) * step)];
		const context = samples.subarray(first, end + OVERLAP);
		const stretched = timeStretch(context, Math.round(context.length / tempo), pitch);
		return stretched.subarray(0, Math.round((end - first) / tempo));
	});
	const out = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
	let offset = 0;
	for (const piece of pieces) {
		out.set(piece, offset);
		offset += piece.length;
	}
	return out;
}
/** Sliding Stretch, which changes the tempo and pitch of the selection gradually from their initial to their final changes. */
export const slidingStretchCommand = resizingCommand({
	id: "effect.sliding-stretch",
	name: "Sliding Stretch",
	fields: [
		sliderField("initialTempoChange", "Initial Tempo Change (%)", [-90, 500, 0.1]),
		sliderField("finalTempoChange", "Final Tempo Change (%)", [-90, 500, 0.1]),
		{
			arg: "initialPitchShift",
			label: "Initial Pitch Shift (semitones)",
			min: -12,
			max: 12,
			step: 0.01,
		},
		{
			arg: "initialPitchShiftPercent",
			label: "Initial Pitch Shift (%)",
			min: -50,
			max: 100,
			step: 0.01,
		},
		{
			arg: "finalPitchShift",
			label: "Final Pitch Shift (semitones)",
			min: -12,
			max: 12,
			step: 0.01,
		},
		{
			arg: "finalPitchShiftPercent",
			label: "Final Pitch Shift (%)",
			min: -50,
			max: 100,
			step: 0.01,
		},
	],
	linked: PITCHES,
	settings: (typed) => {
		const [initial, final] = PITCHES.map((pair) => semitones(typed, pair));
		const percent = (shift = 0) => (2 ** (shift / 12) - 1) * 100;
		return {
			...{ initialTempoChange: Number(typed.initialTempoChange ?? 0) },
			...{ finalTempoChange: Number(typed.finalTempoChange ?? 0) },
			...{ initialPitchShift: initial, initialPitchShiftPercent: percent(initial) },
			...{ finalPitchShift: final, finalPitchShiftPercent: percent(final) },
		};
	},
	process: (channels, settings, rate) => channels.map((samples) => slid(samples, settings, rate)),
});
