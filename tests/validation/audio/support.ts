import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Audio, componentDb, decodeAudio, sameSamples } from "@openware/e2e/audio";
import { expect } from "vitest";
import type {
	AudioEffectSettings,
	AudioLabelTrack,
	AudioSaveOptions,
	AudioState,
	AudioWaveform,
	AudioWaveTrack,
	HeadlessFile,
	HeadlessSession,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import { fixture, opened, session } from "../../harness/validation.ts";

export type Editor = HeadlessSession<AudioState>;

export { random } from "../../harness/seed.ts";
export { fixture };

/** The spec's tolerances: times shown to the millisecond, lengths within 2 ms, levels within 0.1 dB, frequencies within 1 %, and "about". */
export const TOLERANCE = {
	time: 0.0005,
	length: 0.002,
	level: 0.1,
	frequency: 0.01,
	aboutLength: 0.02,
	aboutFrequency: 0.02,
	aboutLevel: 1,
} as const;

// Sessions and files

/** The audio editor with an empty project. */
export function emptyEditor(): Promise<Editor> {
	return session<AudioState>();
}

/** The audio editor with the named files open, a track for each, as a given like "tone.wav is imported" means. */
export function openEditor(...names: string[]): Promise<Editor> {
	return opened<AudioState>(...names);
}

/** Imports audio files as File > Import > Audio does. */
export async function importAudio(tool: Editor, ...names: string[]): Promise<void> {
	await tool.run("file.import-audio", { files: names.map(fixture) });
}

/** The audio editor with `files` open, a track for each, as openEditor opens fixtures. */
export async function openFiles(...files: HeadlessFile[]): Promise<Editor> {
	const tool = await session<AudioState>();
	await tool.open(files);
	return tool;
}

/** Imports files as File > Import > Audio does. */
export async function importFiles(tool: Editor, ...files: HeadlessFile[]): Promise<void> {
	await tool.run("file.import-audio", { files });
}

/** A file made for the run decoded, to compare exports with. */
export function decoded(file: HeadlessFile): Promise<Audio> {
	return decodeAudio(file.bytes);
}

/** Saves with save() and decodes the audio, a default export unless options say otherwise. */
export async function exported(tool: Editor, options: AudioSaveOptions = {}): Promise<Audio> {
	return decodeAudio((await tool.save({ ...options })).bytes);
}

/** Expects two decoded files to have the same rate, channels and samples. */
export function expectSameAudio(actual: Audio, expected: Audio): void {
	expect(actual.sampleRate, "sample rate").toBe(expected.sampleRate);
	expect(actual.channels, "channels").toHaveLength(expected.channels.length);
	for (const [i, samples] of expected.channels.entries()) {
		const same = sameSamples(actual.channels[i] ?? new Float32Array(), samples);
		expect(same, `channel ${i} matches sample for sample`).toBe(true);
	}
}

export const text = (file: HeadlessFile): string => new TextDecoder().decode(file.bytes);

/** Runs `action`, which meets a problem, and returns the problem's text: the rejection's, else the state's. */
export async function problemAfter(tool: Editor, action: () => Promise<unknown>): Promise<string> {
	try {
		await action();
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
	return tool.state().problem ?? "";
}

// Selection and playback

/** Selects `start` to `end` on the tracks at `tracks`, the first track unless others are named. */
export async function select(
	tool: Editor,
	start: number,
	end: number,
	tracks: number[] = [0],
): Promise<void> {
	await tool.run("select.time", { start, end, tracks });
}

/** Puts the cursor at a time on the tracks at `tracks`, the first track unless others are named. */
export async function setCursor(tool: Editor, at: number, tracks: number[] = [0]): Promise<void> {
	await select(tool, at, at, tracks);
}

export async function selectAll(tool: Editor): Promise<void> {
	await tool.run("select.all");
}

/** Selects all of `gap`, a gap drawn for the run, and detaches it at its silences into two clips. */
export async function detachAtSilences(tool: Editor, gap: Gap): Promise<void> {
	const { ends, resumes, seconds } = gap;
	await selectAll(tool);
	await tool.run("clip.detach-at-silences");
	expect(clipSpans(tool)).toEqual([spanName("gap", 0, ends), spanName("gap", resumes, seconds)]);
}

/** Expects the selected time to be `start` to `end`, to the millisecond or within `tolerance`. */
export function expectSelection(
	tool: Editor,
	start: number,
	end: number,
	tolerance: number = TOLERANCE.time,
): void {
	const selection = tool.state().selection;
	expectNear(selection.start, start, tolerance, "selection start");
	expectNear(selection.end, end, tolerance, "selection end");
}

/** The indices of the selected tracks. */
export function selectedTracks(tool: Editor): number[] {
	return tool.state().tracks.flatMap((track, index) => (track.selected ? [index] : []));
}

/** Lets playback run on for `seconds`. */
export async function wait(tool: Editor, seconds: number): Promise<void> {
	await tool.run("transport.wait", { seconds });
}

// Tracks, clips and labels

export function trackNames(tool: Editor): string[] {
	return tool.state().tracks.map((track) => track.name);
}

export function waveTrack(tool: Editor, index = 0): AudioWaveTrack {
	const track = tool.state().tracks[index];
	if (track?.kind !== "wave") throw new Error(`Track ${index} is not an audio track`);
	return track;
}

export function labelTrack(tool: Editor, index: number): AudioLabelTrack {
	const track = tool.state().tracks[index];
	if (track?.kind !== "label") throw new Error(`Track ${index} is not a label track`);
	return track;
}

/** A clip or label as the interface names it: tone, 0.000 to 1.000 s, or Intro, 0.200 s for a point label. */
export function spanName(name: string, start: number, end: number): string {
	const [from, to] = [start.toFixed(3), end.toFixed(3)];
	return from === to ? `${name}, ${from} s` : `${name}, ${from} to ${to} s`;
}

/** The clips of the audio track at `index`, by name and span. */
export function clipSpans(tool: Editor, index = 0): string[] {
	return waveTrack(tool, index).clips.map((clip) => spanName(clip.name, clip.start, clip.end));
}

/** The labels of the label track at `index`, by text and span. */
export function labelSpans(tool: Editor, index: number): string[] {
	return labelTrack(tool, index).labels.map((label) =>
		spanName(label.text, label.start, label.end),
	);
}

/** What the waveform of the track at `index` draws. */
export async function waveform(tool: Editor, index = 0): Promise<AudioWaveform> {
	return (await tool.run("track.waveform", { track: index })) as AudioWaveform;
}

// Effects

/** The values an effect's dialog shows on opening, after choosing `preset` and after typing `settings`. */
export async function effectSettings(
	tool: Editor,
	effect: string,
	options: { preset?: string; settings?: Record<string, unknown> } = {},
): Promise<AudioEffectSettings> {
	return (await tool.run("effect.settings", { effect, ...options })) as AudioEffectSettings;
}

// Settings

type SettingValue = number | string | boolean;

/** A setting as the spec lists it: the value its dialog opens with, and a number's range or a choice's options. */
interface Setting {
	default: SettingValue;
	min?: number;
	max?: number;
	options?: string[];
}

interface CommandSettings {
	command: string;
	settings: Record<string, Setting>;
	presets: string[];
}

/** The spec's settings of each feature, which the harness writes for a validation run (OPENWARE_SETTINGS). */
function specSettings(feature: string): CommandSettings[] {
	const path = process.env.OPENWARE_SETTINGS;
	if (!path) {
		throw new Error(
			"OPENWARE_SETTINGS is not set: run the validation tests through the harness, which writes the spec's settings for them",
		);
	}
	const all = JSON.parse(readFileSync(path, "utf8")) as Record<string, CommandSettings[]>;
	const found = all[feature];
	if (!found) throw new Error(`The spec lists no settings for ${feature}`);
	return found;
}

/** A value the setting allows other than its default, or undefined when the spec gives it no range or options. */
function anotherValue(setting: Setting): SettingValue | undefined {
	if (typeof setting.default === "boolean") return !setting.default;
	if (setting.options) return setting.options.find((option) => option !== setting.default);
	if (setting.min === undefined || setting.max === undefined) return undefined;
	return setting.default === setting.max ? setting.min : setting.max;
}

/** Whether a dialog shows `expected`: a number within a millionth, anything else as it reads. */
function shows(actual: unknown, expected: SettingValue): boolean {
	if (typeof actual === "number" && typeof expected === "number") {
		return Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
	}
	return String(actual) === String(expected);
}

/**
 * A feature's settings criterion: with tone.wav imported and selected, the dialog of each of the
 * feature's commands opens with the defaults the spec lists, shows another allowed value typed into
 * each setting, and offers each factory preset, which changes at least one setting.
 */
export async function expectSettings(feature: string): Promise<void> {
	const tool = await openEditor("tone.wav");
	await tool.run("select.all");
	for (const { command, settings, presets } of specSettings(feature)) {
		const opened = await effectSettings(tool, command);
		for (const [name, setting] of Object.entries(settings)) {
			expect(
				shows(opened[name], setting.default),
				`${command} opens with ${name} at ${JSON.stringify(opened[name])}, the spec's default is ${JSON.stringify(setting.default)}`,
			).toBe(true);
			const value = anotherValue(setting);
			if (value === undefined) continue;
			const typed = await effectSettings(tool, command, { settings: { [name]: value } });
			expect(
				shows(typed[name], value),
				`${command} shows ${name} at ${JSON.stringify(typed[name])} after it is set to ${JSON.stringify(value)}`,
			).toBe(true);
		}
		for (const preset of presets) {
			const chosen = await effectSettings(tool, command, { preset });
			const changed = Object.entries(settings).some(
				([name, setting]) => !shows(chosen[name], setting.default),
			);
			expect(changed, `${command}'s factory preset ${preset} changes a setting`).toBe(true);
		}
	}
}

// Numbers

/** Expects `actual` within `tolerance` of `expected`, naming what was measured when it is not. */
export function expectNear(
	actual: number,
	expected: number,
	tolerance: number,
	what = "value",
): void {
	expect(
		Math.abs(actual - expected),
		`${what} was ${actual}, expected ${expected} ± ${tolerance}`,
	).toBeLessThanOrEqual(tolerance);
}

/** Exports, and returns how much a frequency's component changed from `original`'s, in dB. */
export async function componentChanges(
	tool: Editor,
	original: HeadlessFile,
): Promise<(frequency: number) => number> {
	const [audio, before] = await Promise.all([exported(tool), decoded(original)]);
	return (frequency) => componentDb(audio, frequency) - componentDb(before, frequency);
}

/** A level in dB: 20 log10 of `amplitude`. */
export const db = (amplitude: number): number => 20 * Math.log10(amplitude);

// Inputs made for the run. A test draws its own from the run's seed (tests/harness/seed.ts), with
// the values its criterion depends on, such as a tone's length, level or frequency, so a tool
// cannot know them in advance. Each is made as its fixture is (subnet/harness/scripts).

export const RATE = 44_100;

/** `seconds` of a sine wave of `frequency` Hz and `amplitude`, starting at 0. */
export function sine(frequency: number, seconds: number, amplitude: number): Float64Array {
	const count = Math.round(seconds * RATE);
	return Float64Array.from({ length: count }, (_, n) => {
		return amplitude * Math.sin((2 * Math.PI * frequency * n) / RATE);
	});
}

/** `seconds` of digital silence. */
export const silence = (seconds: number): Float64Array =>
	new Float64Array(Math.round(seconds * RATE));

/** The samples of `parts` one after the other. */
export function joined(...parts: Float64Array[]): Float64Array {
	const all = new Float64Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		all.set(part, at);
		at += part.length;
	}
	return all;
}

/** A 16-bit PCM WAV file at 44.1 kHz with one array of samples, from -1 to 1, for each channel. */
export function wavFile(name: string, ...channels: Float64Array[]): HeadlessFile {
	const frames = channels[0]?.length ?? 0;
	const size = frames * channels.length * 2;
	const bytes = new Uint8Array(44 + size);
	const view = new DataView(bytes.buffer);
	const ascii = (at: number, word: string) => bytes.set(new TextEncoder().encode(word), at);
	ascii(0, "RIFF");
	view.setUint32(4, 36 + size, true);
	ascii(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, channels.length, true);
	view.setUint32(24, RATE, true);
	view.setUint32(28, RATE * channels.length * 2, true);
	view.setUint16(32, channels.length * 2, true);
	view.setUint16(34, 16, true);
	ascii(36, "data");
	view.setUint32(40, size, true);
	for (let frame = 0; frame < frames; frame++) {
		for (const [channel, samples] of channels.entries()) {
			const value = Math.round((samples[frame] ?? 0) * 32768);
			const at = 44 + 2 * (frame * channels.length + channel);
			view.setInt16(at, Math.max(-32768, Math.min(32767, value)), true);
		}
	}
	return { name, bytes };
}

/** Seconds in whole hundredths from `min` to `max`, so that times read to the millisecond stay exact. */
export function hundredths(values: Random, min: number, max: number): number {
	return values.int(Math.round(min * 100), Math.round(max * 100)) / 100;
}

/** A tone made for the run, as tone.wav is made: a sine wave at one frequency and level. */
export interface Tone {
	file: HeadlessFile;
	frequency: number;
	amplitude: number;
	seconds: number;
}

/**
 * A tone drawn from `values`: by default 380 to 500 Hz, at an amplitude of 0.3 to 0.6, 0.9 to 1.5 s
 * long, each unless `fixed` gives it. Unless its frequency is given, the tone holds whole cycles, as
 * tone.wav does, so that it ends as smoothly as it starts. It is named tone.wav unless `name` says
 * otherwise.
 */
export function makeTone(
	values: Random,
	fixed: Partial<Omit<Tone, "file">> = {},
	name = "tone.wav",
): Tone {
	const near = values.int(380, 500);
	const amplitude = fixed.amplitude ?? values.int(300, 600) / 1000;
	const seconds = fixed.seconds ?? hundredths(values, 0.9, 1.5);
	const frequency = fixed.frequency ?? Math.round(near * seconds) / seconds;
	const file = wavFile(name, sine(frequency, seconds, amplitude));
	return { file, frequency, amplitude, seconds };
}

/**
 * A tone drawn from `values` no longer than tone.wav's second, for the effects whose work grows
 * with the length, so that they run in the time a test has, as tone.wav's do.
 */
export function makeShortTone(values: Random, fixed: Partial<Omit<Tone, "file">> = {}): Tone {
	return makeTone(values, { seconds: hundredths(values, 0.8, 1), ...fixed });
}

/** A gap made for the run, as gap.wav is made: a tone, silence, then the tone again. */
export interface Gap {
	file: HeadlessFile;
	frequency: number;
	amplitude: number;
	/** Where the first tone ends and the second starts, and the whole length, in seconds. */
	ends: number;
	resumes: number;
	seconds: number;
}

/**
 * A gap drawn from `values`: 0.4 to 0.6 s of tone, 1.7 to 2.3 s of silence, then 0.4 to 0.6 s of
 * tone, in twentieths of a second at a multiple of 20 Hz, so that each tone holds whole cycles.
 */
export function makeGap(
	values: Random,
	fixed: Partial<Pick<Gap, "frequency" | "amplitude">> = {},
): Gap {
	const frequency = fixed.frequency ?? 20 * values.int(19, 25);
	const amplitude = fixed.amplitude ?? values.int(300, 600) / 1000;
	const twentieths = (min: number, max: number) =>
		values.int(Math.round(20 * min), Math.round(20 * max)) / 20;
	const [first, quiet, last] = [twentieths(0.4, 0.6), twentieths(1.7, 2.3), twentieths(0.4, 0.6)];
	const samples = joined(
		sine(frequency, first, amplitude),
		silence(quiet),
		sine(frequency, last, amplitude),
	);
	const resumes = Math.round((first + quiet) * 100) / 100;
	const seconds = Math.round((resumes + last) * 100) / 100;
	return { file: wavFile("gap.wav", samples), frequency, amplitude, ends: first, resumes, seconds };
}

/** A stereo tone drawn from `values`, as stereo.wav is made: the tone on the left, silence on the right. */
export function makeStereo(values: Random, fixed: Partial<Omit<Tone, "file">> = {}): Tone {
	const tone = makeTone(values, fixed);
	const left = sine(tone.frequency, tone.seconds, tone.amplitude);
	return { ...tone, file: wavFile("stereo.wav", left, new Float64Array(left.length)) };
}

/** A made-up word of three syllables in lowercase, such as kovami, unlike the words of `taken`. */
export function word(values: Random, taken: readonly string[] = []): string {
	for (;;) {
		let made = "";
		for (let i = 0; i < 3; i++)
			made += values.pick([..."bdfgklmnprstvz"]) + values.pick([..."aeiou"]);
		if (!taken.includes(made)) return made;
	}
}

/** A tone with clicks made for the run, as clicks.wav is made: single samples at full scale. */
export interface Clicks extends Tone {
	/** When each click is, in seconds, on a sample of its own. */
	clicks: number[];
}

/** A tone drawn from `values` with three clicks at least 0.15 s apart and from the ends. */
export function makeClicks(values: Random, fixed: Partial<Omit<Tone, "file">> = {}): Clicks {
	const tone = makeTone(values, fixed);
	const samples = sine(tone.frequency, tone.seconds, tone.amplitude);
	const clicks: number[] = [];
	while (clicks.length < 3) {
		const at = values.int(Math.round(0.15 * RATE), samples.length - Math.round(0.15 * RATE));
		if (clicks.every((other) => Math.abs(other * RATE - at) >= 0.15 * RATE)) clicks.push(at / RATE);
	}
	clicks.sort((a, b) => a - b);
	for (const at of clicks) samples[Math.round(at * RATE)] = 1;
	return { ...tone, file: wavFile("clicks.wav", samples), clicks };
}

/** A clipped tone made for the run, as clipped.wav is made: a sine wave at 1.5 cut off at full scale. */
export interface Clipped {
	file: HeadlessFile;
	frequency: number;
	/** The whole cycles it holds. */
	cycles: number;
	seconds: number;
}

/** A clipped tone drawn from `values`: 380 to 500 Hz, a whole number of cycles in 0.9 to 1.5 s. */
export function makeClipped(values: Random): Clipped {
	const frequency = values.int(380, 500);
	const cycles = Math.round(hundredths(values, 0.9, 1.5) * frequency);
	const seconds = cycles / frequency;
	const most = 32767 / 32768;
	const samples = sine(frequency, seconds, 1.5).map((sample) =>
		Math.max(-most, Math.min(most, sample)),
	);
	return { file: wavFile("clipped.wav", samples), frequency, cycles, seconds };
}

/** Noise with a tone made for the run, as noisy.wav is made: noise throughout, the tone from 0.5 to 1.5 s. */
export interface Noisy {
	file: HeadlessFile;
	/** The noise's RMS amplitude, as its standard deviation. */
	noise: number;
	amplitude: number;
	frequency: number;
	seconds: number;
}

/** Noise of 0.006 to 0.011 RMS drawn from `values`, 1.8 to 2.4 s long, with a tone of 0.4 to 0.6. */
export function makeNoisy(values: Random): Noisy {
	const noise = values.int(6, 11) / 1000;
	const amplitude = values.int(400, 600) / 1000;
	const frequency = values.int(380, 500);
	const seconds = hundredths(values, 1.8, 2.4);
	// Gaussian noise by the Box-Muller transform.
	const samples = Float64Array.from({ length: Math.round(seconds * RATE) }, () => {
		const radius = Math.sqrt(-2 * Math.log(1 - values.next()));
		return noise * radius * Math.cos(2 * Math.PI * values.next());
	});
	const tone = sine(frequency, 1, amplitude);
	const at = Math.round(0.5 * RATE);
	for (const [n, sample] of tone.entries()) samples[at + n] = (samples[at + n] ?? 0) + sample;
	return { file: wavFile("noisy.wav", samples), noise, amplitude, frequency, seconds };
}

/** A ramp made for the run, as ramp.wav is made: samples rising evenly from `low` to `high`. */
export interface Ramp {
	file: HeadlessFile;
	low: number;
	high: number;
	seconds: number;
}

/**
 * A ramp drawn from `values`: from -0.6875 to -0.3125 up to 0.3125 to 0.6875, 0.8 to 1.4 s long.
 * Its ends are 32nds, which 16-bit samples and five decimals both hold exactly.
 */
export function makeRamp(values: Random): Ramp {
	const [low, high] = [-values.int(10, 22) / 32, values.int(10, 22) / 32];
	const seconds = hundredths(values, 0.8, 1.4);
	const count = Math.round(seconds * RATE);
	const samples = Float64Array.from(
		{ length: count },
		(_, i) => low + ((high - low) * i) / (count - 1),
	);
	return { file: wavFile("ramp.wav", samples), low, high, seconds };
}

/** A label file made for the run, as labels.txt is made: a point label, then a region label. */
export interface Labels {
	file: HeadlessFile;
	point: { text: string; at: number };
	region: { text: string; start: number; end: number };
}

/** Labels drawn from `values` for a tone at least 0.9 s long: a point before 0.3 s, a region after it. */
export function makeLabels(values: Random): Labels {
	const name = (taken: string[]) => {
		const made = word(values, taken);
		return made[0]?.toUpperCase() + made.slice(1);
	};
	const at = hundredths(values, 0.1, 0.3);
	const start = hundredths(values, at + 0.15, 0.55);
	const end = hundredths(values, start + 0.15, 0.85);
	const point = { text: name([]), at };
	const region = { text: name([point.text.toLowerCase()]), start, end };
	const line = (from: number, to: number, text: string) =>
		`${from.toFixed(6)}\t${to.toFixed(6)}\t${text}\n`;
	const text = line(at, at, point.text) + line(start, end, region.text);
	return { file: { name: "labels.txt", bytes: new TextEncoder().encode(text) }, point, region };
}

/** Imports `labels` as File > Import > Labels does. */
export async function importLabelFile(tool: Editor, labels: Labels): Promise<void> {
	await tool.run("file.import-labels", { files: [labels.file] });
}

/** How the label track shows `labels`, as labelSpans gives it. */
export function labelNames(labels: Labels): string[] {
	const { point, region } = labels;
	return [
		spanName(point.text, point.at, point.at),
		spanName(region.text, region.start, region.end),
	];
}

/** Pulses made for the run, as pulses.wav is made: short tones of 1,000 Hz in silence. */
export interface Pulses {
	file: HeadlessFile;
	/** When each pulse starts, in seconds. */
	starts: number[];
	/** How long each pulse lasts, in seconds. */
	length: number;
	seconds: number;
}

/** Three to five pulses drawn from `values`, 0.08 to 0.12 s long, starting 0.45 to 0.65 s apart. */
export function makePulses(values: Random): Pulses {
	const length = hundredths(values, 0.08, 0.12);
	const amplitude = values.int(300, 600) / 1000;
	const starts: number[] = [hundredths(values, 0.3, 0.6)];
	for (let count = values.int(3, 5); starts.length < count; ) {
		starts.push(Math.round(((starts.at(-1) ?? 0) + hundredths(values, 0.45, 0.65)) * 100) / 100);
	}
	const seconds = Math.round(((starts.at(-1) ?? 0) + hundredths(values, 0.4, 0.6)) * 100) / 100;
	const samples = silence(seconds);
	for (const start of starts) samples.set(sine(1000, length, amplitude), Math.round(start * RATE));
	return { file: wavFile("pulses.wav", samples), starts, length, seconds };
}

/** A chord made for the run, as chord.wav is made: 100 Hz and 5,000 Hz, each at a level of its own. */
export interface Chord {
	file: HeadlessFile;
	low: number;
	high: number;
	seconds: number;
}

/** A chord drawn from `values`: each part at an amplitude of 0.1 to 0.3, 0.9 to 1.5 s long. */
export function makeChord(values: Random): Chord {
	const [low, high] = [values.int(100, 300) / 1000, values.int(100, 300) / 1000];
	const seconds = hundredths(values, 0.9, 1.5);
	const samples = sine(100, seconds, low).map(
		(sample, n) => sample + high * Math.sin((2 * Math.PI * 5000 * n) / RATE),
	);
	return { file: wavFile("chord.wav", samples), low, high, seconds };
}

// Files between apps

const EXECUTABLE = process.platform === "win32" ? ".exe" : "";

/**
 * The audio editor beside the apps a test installed, as the Openware app installs them: a folder
 * named by each app's id with its program and app.json, which says what the app opens. The native
 * editor reads them (OPENWARE_APPS_HOME), and OPENWARE_HANDOFF_TEST makes it write the app it would
 * start and the files to `sent`, one line for each send, and start nothing. The browser editor's
 * session runs without the platform and needs neither.
 */
export async function editorBeside(
	installed: Record<string, string[]>,
): Promise<{ tool: Editor; sent: string }> {
	const folder = mkdtempSync(join(tmpdir(), "openware-send-to-"));
	const apps = join(folder, "apps");
	for (const [id, opens] of Object.entries(installed)) {
		mkdirSync(join(apps, id), { recursive: true });
		writeFileSync(join(apps, id, `${id}${EXECUTABLE}`), "stand-in");
		const record = { id, name: `The ${id}`, project: id, version: "1.0.0", opens };
		writeFileSync(join(apps, id, "app.json"), JSON.stringify(record));
	}
	const sent = join(folder, "sent.txt");
	const tool: Editor = await session<AudioState>({
		OPENWARE_APPS_HOME: apps,
		OPENWARE_HANDOFF_TEST: sent,
	});
	return { tool, sent };
}
