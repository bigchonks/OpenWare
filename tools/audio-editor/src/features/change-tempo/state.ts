import type { Args } from "../../model/command.ts";
import { sliderField } from "../../model/effect.ts";
import { resizingCommand } from "../../model/generator.ts";
import { project } from "../../model/project.ts";
import { timeStretch } from "../../shared/time-stretch.ts";

/** The tempo Beats per minute from opens with. */
const TEMPO = 120;
/** The percent change the settings typed ask for: typed in itself, else to a new length, else from one tempo to the other. */
function percentOf(typed: Args, length: number, from: number): number {
	if (typed.percentChange !== undefined) return Number(typed.percentChange);
	if (typed.lengthTo !== undefined) return (length / Number(typed.lengthTo) - 1) * 100;
	const to = Number(typed.beatsPerMinuteTo ?? from);
	return from > 0 && to > 0 ? (to / from - 1) * 100 : 0;
}
/** Change Tempo, which makes the selection shorter or longer without changing its pitch. */
export const changeTempoCommand = resizingCommand({
	id: "effect.change-tempo",
	name: "Change Tempo",
	fields: [
		sliderField("percentChange", "Percent Change", [-95, 400, 0.001]),
		{ arg: "beatsPerMinuteFrom", label: "Beats per minute from", min: 1, step: 0.001 },
		{ arg: "beatsPerMinuteTo", label: "Beats per minute to", min: 1, step: 0.001 },
		{ arg: "lengthTo", label: "Length (seconds) to", min: 0.001, step: 0.001 },
		{ arg: "useHighQualityStretching", label: "Use high quality stretching (slow)" },
	],
	linked: [["percentChange", "beatsPerMinuteTo", "lengthTo"]],
	settings: (typed) => {
		const length = project.selection.end - project.selection.start;
		const from = Number(typed.beatsPerMinuteFrom ?? TEMPO);
		const percent = percentOf(typed, length, from);
		return {
			percentChange: percent,
			beatsPerMinuteFrom: from,
			beatsPerMinuteTo: from * (1 + percent / 100),
			lengthTo: length / (1 + percent / 100),
			useHighQualityStretching: typed.useHighQualityStretching === true,
		};
	},
	refusal: ({ percentChange }) =>
		Number(percentChange) >= -95 && Number(percentChange) <= 400
			? undefined
			: "Choose a Percent Change from -95 to 400.",
	process: (channels, { percentChange }) =>
		channels.map((samples) =>
			timeStretch(samples, Math.round(samples.length / (1 + Number(percentChange) / 100))),
		),
});
