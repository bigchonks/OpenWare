import { batch } from "solid-js";
import type { Args, Command } from "./command.ts";
import {
	type Effect,
	type EffectField,
	effectCommand,
	effectSettings,
	noAudioMessage,
	playPreview,
	previewLength,
} from "./effect.ts";
import { pushState } from "./history.ts";
import { addTrack, isAudio, newTrack, project, setProject, type Track } from "./project.ts";
import { selectTime, selectTracks } from "./selection.ts";

/** A generator's Duration, in seconds, while only a cursor or nothing is selected. */
const CURSOR_DURATION = 30;
/** A track's audio as editing changes it: its rate, its samples by timeline position and the clips that place them. */
type TrackAudio = Pick<Track, "sampleRate" | "channels" | "clips">;
/** A track's audio with the time from `from` to `to` replaced by `piece`, which starts at `from`, as Paste does. */
type Splicer = (track: TrackAudio, from: number, to: number, piece: TrackAudio) => TrackAudio;
let splice: Splicer = (track) => track;
/** Connects how generated sound goes into a track: in place of the selected time, else at the cursor. */
export function connectSplicer(next: Splicer): void {
	splice = next;
}
/** A track's audio with `piece` in place of the time from `from` to `to`, as Paste does. */
export const spliced: Splicer = (...args) => splice(...args);
/** The generator's sound with `settings` at `rate`, as a piece holding one clip named after the generator. */
function sound(generator: Effect, settings: Args, rate: number): TrackAudio {
	const duration = Number(settings.duration);
	const silence = new Float32Array(Math.round(duration * rate));
	const channels = generator.process([silence], settings, rate);
	return { sampleRate: rate, channels, clips: [{ name: generator.name, start: 0, end: duration }] };
}
/**
 * Generates the sound as one undo step: it replaces the selected time of the selected tracks, or goes in
 * at the cursor, or with no track selected, on a new track named after the generator at 0 s. Preview
 * plays the sound instead, changing nothing.
 */
function generate(generator: Effect, args: Args): void {
	const settings = effectSettings(generator, args);
	const refusal = generator.refusal?.(settings);
	if (refusal !== undefined) throw new Error(refusal);
	const duration = Number(settings.duration);
	const { rate } = project;
	if (args.preview === true) {
		const preview = newTrack(generator.name, rate, sound(generator, settings, rate).channels);
		playPreview([preview], 0, Math.min(duration, previewLength()));
		return;
	}
	const { start, end } = project.selection;
	const selected = project.tracks.filter((track) => track.selected && isAudio(track));
	if (selected.length === 0) {
		addTrack(generator.name, rate, sound(generator, settings, rate).channels);
		selectTracks(project.tracks.slice(-1).map((track) => track.id));
	}
	batch(() => {
		for (const track of selected) {
			const audio = splice(track, start, end, sound(generator, settings, track.sampleRate));
			setProject("tracks", (each) => each.id === track.id, audio);
		}
	});
	const from = selected.length === 0 ? 0 : start;
	selectTime(from, from + duration);
	pushState(`Generated ${generator.name}`, generator.name);
}
/**
 * The command of `generator`, which its dialog's Generate and Preview, its Generate menu item and the
 * session run. Its settings open with the selection's length as Duration, which must be above 0 s; its own
 * `settings` may change them, such as a Duration that follows the others.
 */
export function generatorCommand(generator: Effect): Command {
	const opening = () => {
		const { start, end } = project.selection;
		return end > start ? end - start : CURSOR_DURATION;
	};
	const full: Effect = {
		...generator,
		generator: true,
		settings: (typed) => {
			const values = { duration: opening(), ...generator.defaults, ...typed };
			return generator.settings?.(values) ?? values;
		},
		refusal: (settings) =>
			Number(settings.duration) > 0 ? undefined : "Choose a Duration above 0 s.",
	};
	return { ...effectCommand(full), run: (args) => generate(full, args) };
}
/**
 * The audio of `tracks` with the time `span` holds replaced by what `effect` makes of all their channels at
 * once, at the first one's rate, which may be longer or shorter, and the new length. Each piece keeps the
 * name of the first clip it replaces.
 */
function resized(
	tracks: Track[],
	effect: Effect,
	settings: Args,
	span: { start: number; end: number },
) {
	const rate = tracks[0]?.sampleRate ?? project.rate;
	const [first, last] = [span.start, span.end].map((time) => Math.round(time * rate));
	const parts = tracks.flatMap((track) =>
		track.channels.map((samples) => samples.slice(first, last)),
	);
	const changed = effect.process(parts, settings, rate);
	const length = (changed[0]?.length ?? 0) / rate;
	const audio = tracks.map((track, i) => {
		const from = tracks.slice(0, i).reduce((sum, each) => sum + each.channels.length, 0);
		const channels = changed.slice(from, from + track.channels.length);
		const replaced = track.clips.find((clip) => clip.end > span.start && clip.start < span.end);
		const clips = [{ name: replaced?.name ?? effect.name, start: 0, end: length }];
		return splice(track, span.start, span.end, { sampleRate: rate, channels, clips });
	});
	return { audio, length };
}
/** Applies an effect that changes the selection's length to the selected tracks, together when it links them, as one undo step and selects the result, or previews it, changing nothing. */
function resize(effect: Effect, args: Args): void {
	const { start, end } = project.selection;
	const selected = project.tracks.filter((track) => track.selected && isAudio(track));
	if (end <= start || selected.length === 0) throw new Error(noAudioMessage(effect.name));
	const settings = effectSettings(effect, args);
	const refusal = effect.refusal?.(settings);
	if (refusal !== undefined) throw new Error(refusal);
	const groups = effect.together?.(settings) ? [selected] : selected.map((track) => [track]);
	const results = groups.map((group) => resized(group, effect, settings, { start, end }));
	const [changed, length] = [results.flatMap((result) => result.audio), results[0]?.length ?? 0];
	if (args.preview === true) {
		const tracks = selected.map((track, i) => ({ ...track, ...changed[i] }));
		playPreview(tracks, start, start + Math.min(length, previewLength()));
		return;
	}
	batch(() => {
		selected.forEach((track, i) => {
			setProject("tracks", (each) => each.id === track.id, changed[i] ?? {});
		});
	});
	selectTime(start, start + length);
	pushState(`Applied effect: ${effect.name}`, effect.name);
}
/** The command of an effect whose `process` may change the selection's length: its result replaces the selected audio and later audio moves. */
export function resizingCommand(effect: Effect): Command {
	return { ...effectCommand(effect), run: (args) => resize(effect, args) };
}
const sine = (cycle: number) => Math.sin(2 * Math.PI * cycle);
/** Each waveform's level, from -1 to 1, at `cycle` of the way through a period; Square, no alias adds the odd harmonics up to number `top`. */
const WAVEFORMS: Record<string, (cycle: number, top: number) => number> = {
	sine,
	square: (cycle) => (cycle < 0.5 ? 1 : -1),
	sawtooth: (cycle) => 2 * ((cycle + 0.5) % 1) - 1,
	"square-no-alias": (cycle, top) => {
		let sum = 0;
		for (let harmonic = 1; harmonic <= top; harmonic += 2) sum += sine(harmonic * cycle) / harmonic;
		return (4 / Math.PI) * sum;
	},
	triangle: (cycle) => 1 - 4 * Math.abs(((cycle + 0.25) % 1) - 0.5),
};
/** The Waveform combobox of the generators that make tones. */
export const waveformField: EffectField = {
	arg: "waveform",
	label: "Waveform",
	options: [
		["sine", "Sine"],
		["square", "Square"],
		["sawtooth", "Sawtooth"],
		["square-no-alias", "Square, no alias"],
		["triangle", "Triangle"],
	],
};
/** `length` samples at `rate` of a waveform whose frequency in Hz and peak amplitude at each point `at`, from 0 at the start to 1 at the end, are given. */
export function oscillate(
	{ waveform, length, rate }: { waveform: unknown; length: number; rate: number },
	frequency: (at: number) => number,
	amplitude: (at: number) => number,
): Float32Array {
	const shape = WAVEFORMS[String(waveform)] ?? sine;
	let cycle = 0;
	return Float32Array.from({ length }, (_, i) => {
		const hz = Math.min(frequency(i / length), rate / 2);
		const level = amplitude(i / length) * shape(cycle, Math.floor(rate / 2 / hz));
		cycle = (cycle + hz / rate) % 1;
		return level;
	});
}
/** The samples scaled so that their peak is `amplitude`; silence stays as it is. */
export function atPeak(samples: Float32Array, amplitude: number): Float32Array {
	const peak = samples.reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
	return samples.map((sample) => (sample * amplitude) / (peak || 1));
}
