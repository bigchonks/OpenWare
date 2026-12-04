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
import { fixture, opened, session } from "../../harness/validation.ts";

export type Editor = HeadlessSession<AudioState>;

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

/** Imports a label file as File > Import > Labels does, labels.txt unless another is named. */
export async function importLabels(tool: Editor, name = "labels.txt"): Promise<void> {
	await tool.run("file.import-labels", { files: [fixture(name)] });
}

/** Saves with save() and decodes the audio, a default export unless options say otherwise. */
export async function exported(tool: Editor, options: AudioSaveOptions = {}): Promise<Audio> {
	return decodeAudio((await tool.save({ ...options })).bytes);
}

/** A fixture decoded, to compare exports with. */
export function fixtureAudio(name: string): Promise<Audio> {
	return decodeAudio(fixture(name).bytes);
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

/** Selects all of gap.wav and detaches it at its silences into two clips. */
export async function detachAtSilences(tool: Editor): Promise<void> {
	await selectAll(tool);
	await tool.run("clip.detach-at-silences");
	expect(clipSpans(tool)).toEqual(["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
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
function spanName(name: string, start: number, end: number): string {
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

/** Exports, and returns how much a frequency's component changed from the fixture's, in dB. */
export async function componentChanges(
	tool: Editor,
	original: string,
): Promise<(frequency: number) => number> {
	const [audio, before] = await Promise.all([exported(tool), fixtureAudio(original)]);
	return (frequency) => componentDb(audio, frequency) - componentDb(before, frequency);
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
