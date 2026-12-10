import { createSignal } from "solid-js";
import { type Args, type Command, command } from "../../model/command.ts";
import {
	type Effect,
	effectCommand,
	effectFor,
	effectSettings,
	lastEffect,
	repeatLastEffect,
} from "../../model/effect.ts";
import { project } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";

/** The largest gain Amplify gives either way, in dB. */
const AMPLIFY_LIMIT = 50;
/** Each effect's user presets by name, keyed by the effect's command. */
const [presets, setPresets] = createSignal<Record<string, Record<string, Args>>>({});
const selected = () => project.tracks.filter((track) => track.selected);
/** The peak of the clips' audio in the selected time of the selected tracks, in dB. */
function selectedPeakDb(): number {
	const { start, end } = project.selection;
	const spans = selected().flatMap((track) =>
		track.clips.flatMap((clip) => {
			const edges = [Math.max(start, clip.start), Math.min(end, clip.end)];
			const [first, last] = edges.map((time) => Math.round(time * track.sampleRate));
			return track.channels.map((samples) => samples.subarray(first, last));
		}),
	);
	const peak = spans.reduce((top, part) => part.reduce((p, s) => Math.max(p, Math.abs(s)), top), 0);
	return 20 * Math.log10(peak);
}
/** The gain Amplify gives: the one typed, else the one that gives the new peak typed, else the one that brings the peak to 0 dB. */
function amplifyGain(typed: Args, peak: number): number {
	if (typed.amplification !== undefined) return Number(typed.amplification);
	if (typed.newPeakAmplitude !== undefined) return Number(typed.newPeakAmplitude) - peak;
	return -peak;
}
const amplify: Effect = {
	id: "effect.amplify",
	name: "Amplify",
	fields: [
		{ arg: "amplification", label: "Amplification (dB)", min: -50, max: 50, slider: true },
		{ arg: "newPeakAmplitude", label: "New Peak Amplitude (dB)", step: 0.1 },
		{ arg: "allowClipping", label: "Allow clipping" },
	],
	linked: [["amplification", "newPeakAmplitude"]],
	settings: (typed) => {
		const peak = selectedPeakDb();
		const gain = amplifyGain(typed, peak);
		const amplification = Math.max(-AMPLIFY_LIMIT, Math.min(AMPLIFY_LIMIT, gain));
		return {
			amplification,
			newPeakAmplitude: peak + amplification,
			allowClipping: !!typed.allowClipping,
		};
	},
	refusal: (settings) =>
		!settings.allowClipping && Number(settings.newPeakAmplitude) > 1e-6
			? "The new peak would be above 0 dB; check Allow clipping to amplify this far."
			: undefined,
	process: (channels, { amplification }) => {
		const factor = 10 ** (Number(amplification) / 20);
		return channels.map((samples) => samples.map((sample) => sample * factor));
	},
};
export const amplifyCommand = effectCommand(amplify);
/** The settings an effect's dialog opens with, after `preset` and typing `settings`. */
function dialogSettings({ effect, preset, settings }: Args): Args {
	const factory = effectFor(effect).factoryPresets?.[String(preset)];
	const chosen = presets()[String(effect)]?.[String(preset)] ?? factory ?? {};
	const typed = { ...chosen, ...(settings as Args | undefined) };
	return effectSettings(effectFor(effect), typed);
}
/** Keeps `settings` as the user preset `name` of `effect`, the settings left out as the dialog opens. */
function addPreset({ effect, name, settings }: Args): void {
	const kept = dialogSettings({ effect, settings });
	const id = String(effect);
	setPresets({ ...presets(), [id]: { ...presets()[id], [String(name)]: kept } });
}
/** Removes the user preset `name` of `effect`. */
export function deletePreset(effect: string, name: string): void {
	const { [name]: _, ...kept } = presets()[effect] ?? {};
	setPresets({ ...presets(), [effect]: kept });
}
/** Repeat Last Effect, first in the Effect menu and named after the last effect applied, which applies it again with the same settings. */
export const repeatCommand: Command = {
	...command("effect.repeat-last", "Repeat Last Effect", "Ctrl+R", repeatLastEffect),
	get name() {
		const last = lastEffect();
		return last === undefined ? "Repeat Last Effect" : `Repeat ${last.effect.name}`;
	},
	enabled: () => transport.state !== "Playing" && lastEffect() !== undefined,
};
const settingsCommand = command("effect.settings", "Settings", undefined, dialogSettings);
const savePresetCommand = command("effect.save-preset", "Save Preset", undefined, addPreset);
export const commands = [amplifyCommand, repeatCommand, settingsCommand, savePresetCommand];
export { presets };
