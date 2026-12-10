import type { Args } from "../../model/command.ts";
import { effectCommand } from "../../model/effect.ts";
import { project } from "../../model/project.ts";
import { noteOf } from "../../shared/note-of.ts";
import { timeStretch } from "../../shared/time-stretch.ts";
import { foundFrequency } from "./logic/found-frequency.ts";

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOTE_OPTIONS = NOTES.map((note): [string, string] => [note, note]);
/** The MIDI note number of a frequency, with cents as fractions: A4, 440 Hz, is 69. */
const noteNumber = (hz: number) => 69 + 12 * Math.log2(hz / 440);
/** The frequency found in the selected audio of the first selected track, or 0 when none is. */
function selectedFrequency(): number {
	const track = project.tracks.find((each) => each.selected);
	if (track === undefined) return 0;
	const [first, last] = [project.selection.start, project.selection.end].map((time) =>
		Math.round(time * track.sampleRate),
	);
	return foundFrequency(
		track.channels[0]?.subarray(first, last) ?? new Float32Array(),
		track.sampleRate,
	);
}
/** The factor the settings typed raise the pitch by, from the first typed of the semitones, the percent change, the frequency and the note to change to. */
function factorOf(typed: Args, from: number): number {
	if (typed.semitones !== undefined) return 2 ** (Number(typed.semitones) / 12);
	if (typed.percentChange !== undefined) return 1 + Number(typed.percentChange) / 100;
	if (typed.frequencyTo !== undefined) return Number(typed.frequencyTo) / from;
	if (typed.pitchTo === undefined && typed.octaveTo === undefined) return 1;
	const note = NOTES.indexOf(String(typed.pitchTo ?? noteOf(from).pitch));
	const to = note + 12 * (Number(typed.octaveTo ?? noteOf(from).octave) + 1);
	return 2 ** ((to - noteNumber(from)) / 12);
}
/** Change Pitch, which raises or lowers the selection's pitch without changing its length. */
export const changePitchCommand = effectCommand({
	id: "effect.change-pitch",
	name: "Change Pitch",
	fields: [
		{ arg: "pitchFrom", label: "Pitch from", options: NOTE_OPTIONS },
		{ arg: "octaveFrom", label: "Octave from", step: 1 },
		{ arg: "pitchTo", label: "Pitch to", options: NOTE_OPTIONS },
		{ arg: "octaveTo", label: "Octave to", step: 1 },
		{ arg: "semitones", label: "Semitones (half-steps)", step: 0.01 },
		{ arg: "frequencyFrom", label: "Frequency (Hz) from", min: 1, step: 0.001 },
		{ arg: "frequencyTo", label: "Frequency (Hz) to", min: 1, step: 0.001 },
		{ arg: "percentChange", label: "Percent Change", min: -99, max: 3000, step: 0.001 },
		{ arg: "useHighQualityStretching", label: "Use high quality stretching (slow)" },
	],
	linked: [["pitchTo", "octaveTo", "semitones", "frequencyTo", "percentChange"]],
	settings: (typed) => {
		const from = Number(typed.frequencyFrom ?? selectedFrequency());
		const factor = factorOf(typed, from);
		const [found, target] = [noteOf(from), noteOf(from * factor)];
		return {
			...{ pitchFrom: found.pitch, octaveFrom: found.octave },
			...{ pitchTo: target.pitch, octaveTo: target.octave },
			semitones: 12 * Math.log2(factor),
			frequencyFrom: from,
			frequencyTo: from * factor,
			percentChange: (factor - 1) * 100,
			useHighQualityStretching: typed.useHighQualityStretching === true,
		};
	},
	refusal: ({ percentChange }) =>
		Number(percentChange) >= -99 && Number(percentChange) <= 3000
			? undefined
			: "Choose a Percent Change from -99 to 3000.",
	process: (channels, { percentChange }) =>
		channels.map((samples) =>
			timeStretch(samples, samples.length, 1 + Number(percentChange) / 100),
		),
});
