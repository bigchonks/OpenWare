import type { AudioAnalysis } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { type Args, type Command, command, interfaceSession, runCommand } from "./command.ts";
import { pushState } from "./history.ts";
import { preferences } from "./preferences.ts";
import { isAudio, project, setProject, type Track } from "./project.ts";
import { selectAll } from "./selection.ts";
import { transport } from "./transport.ts";

/** How much of the selection Preview plays, in seconds: the Effects preview length Preferences sets. */
export const previewLength = () => preferences.effectsPreviewLength;
/** A setting in an effect's dialog: a spinbutton, with a slider of the same name when `slider` is set, a checkbox for a switch, or a combobox of `options`, each a value and its label, or radio buttons when `radio` is set. */
export interface EffectField {
	arg: string;
	label: string;
	min?: number;
	max?: number;
	step?: number;
	slider?: boolean;
	options?: [string, string][];
	radio?: boolean;
}
/** A spinbutton setting with a slider of the same name, from `min` to `max` in steps of `step`. */
export const sliderField = (arg: string, label: string, [min, max, step]: number[]): EffectField =>
	({ arg, label, min, max, step, slider: true }) as EffectField;
/** An option as its value reads: in lowercase with hyphens and without apostrophes, such as pitch-tempo for Pitch/Tempo. */
export const optionValue = (label: string) =>
	label
		.toLowerCase()
		.replace(/'/g, "")
		.replace(/[^a-z0-9]+/g, "-");
/** A combobox setting of the options `labels` names, each valued as `optionValue` reads it. */
export const choiceField = (arg: string, label: string, labels: string[]): EffectField => ({
	...{ arg, label },
	options: labels.map((each) => [optionValue(each), each]),
});
/** An effect the spec lists, named by its command, such as effect.amplify, and its name in the Effect menu. */
export interface Effect {
	id: string;
	name: string;
	/** The settings of its dialog; an effect without them runs at once from the menu. */
	fields?: EffectField[];
	/** Groups of settings that stand for one another, such as a gain and the peak it gives: typing one sets the others of its group. */
	linked?: string[][];
	/** The settings the dialog opens with, when they do not depend on the audio. */
	defaults?: Args;
	/** Settings that come with the effect by name, which Presets and settings > Factory Presets loads. */
	factoryPresets?: Record<string, Args>;
	/** What the dialog shows as it opens on the selection, with `typed` typed in and the settings that follow them in step; the defaults with `typed` over them without it. */
	settings?: (typed: Args) => Args;
	/** Whether `process` gets each channel whole, with the selection from the setting `first` to before `last`, in samples, to rebuild it from the audio on each side. */
	whole?: boolean;
	/** Whether, with these settings, the selected tracks go through `process` together, their channels in one list. */
	together?: (settings: Args) => boolean;
	/** Commands of buttons in its dialog that run and then close it, such as Get Noise Profile. */
	actions?: Command[];
	/** What its dialog's Apply does with the settings in place of running its command, such as saving a file. */
	apply?: (settings: Args) => Promise<unknown>;
	/** Whether it is a generator, whose dialog has a Duration and Generate and opens without audio selected. */
	generator?: boolean;
	/** Why Apply is disabled with these settings, when it is. */
	refusal?: (settings: Args) => string | undefined;
	/** A copy of each channel's selected samples, changed with the settings at the track's rate. */
	process: (channels: Float32Array[], settings: Args, rate: number) => Float32Array[];
}
/** Plays tracks in place of the project's from one time to another, as Preview does. */
type Player = (tracks: Track[], from: number, to: number) => void;
let player: Player = () => undefined;
/** Plays tracks in place of the project's through the connected player, as Preview does. */
export const playPreview: Player = (tracks, from, to) => player(tracks, from, to);
const effects = new Map<string, Effect>();
const [lastEffect, setLastEffect] = createSignal<{ effect: Effect; args: Args }>();
/** The effect whose dialog is open, and the message shown with OK, such as No audio selected. */
const [dialogFor, setDialogFor] = createSignal<Effect>();
const [notice, setNotice] = createSignal<{ title: string; text: string }>();
const selectedTracks = () => project.tracks.filter((track) => track.selected && isAudio(track));
const notPlaying = () => transport.state !== "Playing";
/** True when time is selected on a track, so an effect has audio to work on. */
const hasSelectedAudio = () =>
	project.selection.end > project.selection.start && selectedTracks().length > 0;
const canRun = () => hasSelectedAudio() || preferences.selectAllAudioIfSelectionRequired;
/** What the No audio selected message says for the effect named `name`. */
export const noAudioMessage = (name: string) =>
	`Select the audio for ${name} to use (for example, Ctrl + A to Select All) then try again.`;
/** Shows the No audio selected message for the effect or analyzer named `name`. */
const noAudioNotice = (name: string) =>
	setNotice({ title: "No audio selected", text: noAudioMessage(name) });
/** Connects the player that Preview plays through. */
export function connectPlayer(play: Player): void {
	player = play;
}
/** The effect registered under the command id `id`, if there is one. */
export const findEffect = (id: unknown): Effect | undefined => effects.get(String(id));
/** The effect registered under the command id `id`. */
export function effectFor(id: unknown): Effect {
	const effect = findEffect(id);
	if (effect === undefined) throw new Error(`${String(id)} is not an effect of this build.`);
	return effect;
}
/** Whether `field` cannot take `value`: a number outside its range, or not one of its options. */
function badSetting({ min = -Infinity, max = Infinity, options }: EffectField, value: unknown) {
	if (options) return !options.some(([option]) => option === String(value));
	return Number(value) < min || Number(value) > max;
}
/** What the dialog of `effect` shows as it opens on the selection, with `typed` typed in; refuses a value a setting cannot take. */
export function effectSettings(effect: Effect, typed: Args): Args {
	for (const field of effect.fields ?? []) {
		const value = typed[field.arg];
		if (value !== undefined && badSetting(field, value))
			throw new Error(`${field.label} cannot be ${JSON.stringify(value)}.`);
	}
	return effect.settings?.(typed) ?? { ...effect.defaults, ...typed };
}
/** The track's channels with the samples between the times of `span` changed by `effect`. */
function processed(track: Track, effect: Effect, settings: Args, span: [number, number]) {
	const [first, last] = span.map((time) => Math.round(time * track.sampleRate));
	const [from, to] = effect.whole ? [0, undefined] : [first, last];
	const parts = track.channels.map((samples) => samples.slice(from, to));
	const changed = effect.process(parts, { ...settings, first, last }, track.sampleRate);
	return track.channels.map((samples, channel) => {
		const out = samples.slice();
		out.set(changed[channel] ?? [], Math.min(from ?? 0, out.length));
		return out;
	});
}
/** Plays the start of the selection, up to the preview length, with `effect` applied, changing nothing. */
function preview(effect: Effect, settings: Args): void {
	const { start, end } = project.selection;
	const to = Math.min(end, start + previewLength());
	const tracks = selectedTracks().map((track) => ({
		...track,
		channels: processed(track, effect, settings, [start, to]),
	}));
	player(tracks, start, to);
}
/** Applies `effect` with the settings `args` asks for to the selected audio of every selected track as one undo step, or previews it, as its dialog's Apply and Preview do. */
function run(effect: Effect, args: Args): void {
	if (!hasSelectedAudio() && preferences.selectAllAudioIfSelectionRequired) selectAll();
	if (!hasSelectedAudio()) throw new Error(noAudioMessage(effect.name));
	const settings = effectSettings(effect, args);
	const refusal = effect.refusal?.(settings);
	if (refusal !== undefined) throw new Error(refusal);
	if (args.preview === true) {
		preview(effect, settings);
		return;
	}
	const span: [number, number] = [project.selection.start, project.selection.end];
	const changed = selectedTracks().map((track) => ({
		id: track.id,
		channels: processed(track, effect, settings, span),
	}));
	batch(() => {
		for (const { id, channels } of changed)
			setProject("tracks", (each) => each.id === id, { channels });
	});
	pushState(`Applied effect: ${effect.name}`, effect.name);
	setLastEffect({ effect, args });
}
/** Applies the last effect again to the selection with the same settings, as Repeat Last Effect does. */
export function repeatLastEffect(): void {
	const last = lastEffect();
	if (last !== undefined) run(last.effect, last.args);
}
/** The command of `effect`, which its dialog's Apply and Preview, its menu item and the session run; registers it by id and by name. */
export function effectCommand(effect: Effect): Command {
	effects.set(effect.id, effect).set(effect.name, effect);
	const applying = command(effect.id, effect.name, undefined, (args) => run(effect, args));
	return { ...applying, enabled: notPlaying };
}
/** The menu item of the effect or generator `applying` runs: its dialog, or the effect at once when it has none, and for an effect with no audio selected, the No audio selected message. */
export function effectItem(applying: Command): Command {
	const effect = effectFor(applying.id);
	const open = () => (effect.fields ? setDialogFor(effect) : runCommand(applying));
	return {
		name: effect.name,
		enabled: notPlaying,
		run: () => (effect.generator || canRun() ? open() : noAudioNotice(effect.name)),
	};
}
/** The Analyze menu item of an analyzer without settings: the message its command resolves with, in a dialog named after it, or with no audio selected, the No audio selected message. */
export function analyzerItem(analyzing: Command): Command {
	const show = (result: unknown) =>
		setNotice({ title: analyzing.name, text: (result as AudioAnalysis).message ?? "" });
	const analyze = () =>
		interfaceSession()
			.run(String(analyzing.id))
			.then(show, () => undefined);
	return {
		name: analyzing.name,
		enabled: notPlaying,
		run: () => (hasSelectedAudio() ? analyze() : noAudioNotice(analyzing.name)),
	};
}
/** The samples run through a filter section, whose coefficients b0, b1, b2, a1 and a2 are divided by a0. */
export function filtered(input: Float32Array, [b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0]: number[]) {
	let [x1, x2, y1, y2] = [0, 0, 0, 0];
	return input.map((x) => {
		const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
		[x2, x1, y2, y1] = [x1, x, y1, y];
		return y;
	});
}
/** A shelf filter section of slope 1 that changes the frequencies below `hz`, or above it when `high`, by `gain` dB. */
export function shelfSection(high: boolean, hz: number, gain: number, rate: number): number[] {
	const w = (2 * Math.PI * Math.min(hz, rate * 0.49)) / rate;
	const [a, cos, k] = [10 ** (gain / 40), Math.cos(w), high ? 1 : -1];
	const b = Math.sqrt(2 * a) * Math.sin(w);
	const [near, far] = [a + 1 + k * (a - 1) * cos, a + 1 - k * (a - 1) * cos];
	const [sum, difference] = [a - 1 + k * (a + 1) * cos, a - 1 - k * (a + 1) * cos];
	const section = [a * (near + b), -2 * k * a * sum, a * (near - b), 2 * k * difference, far - b];
	return section.map((each) => each / (far + b));
}
export { dialogFor, lastEffect, notice, setDialogFor, setNotice };
