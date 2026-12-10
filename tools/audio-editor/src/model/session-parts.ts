import type { Openware } from "@openware/tool-sdk";
import type { AudioState, HeadlessFile } from "@openware/tool-sdk/headless";
import type { Args } from "./command.ts";
import { lastEffect } from "./effect.ts";
import { historyStep, historySteps } from "./history.ts";
import { type Preferences, preferences, setPreferences } from "./preferences.ts";
import { focusIndex, project } from "./project.ts";
import { gridProject, gridView } from "./snap.ts";
import { syncLock } from "./sync-lock.ts";
import { transportState } from "./transport.ts";
import { waveTrack } from "./wave-track.ts";

type StatePart = () => object;
type SaveFormat = (options: Args) => HeadlessFile;
/** Decoded audio: its sample rate and one array of samples per channel. */
export interface DecodedAudio {
	sampleRate: number;
	channels: Float32Array[];
}
/** Decoding in steps: each step yields how much of the file is decoded, from 0 to 1, and the last returns the audio. */
export type Decoding = Generator<number, DecodedAudio, void>;
type Decoder = (file: HeadlessFile) => Decoding | undefined;

const stateParts: { field: string; part: StatePart }[] = [];
const starts: ((fresh: boolean) => void)[] = [];
const ends: ((crash: boolean) => void)[] = [];
let starting = false;
let kept = new Map<string, unknown>();
let keptFiles = new Map<string, HeadlessFile>();
let keeper: (values: Record<string, unknown>) => void = () => undefined;
let fileKeeper: (key: string, file: HeadlessFile | undefined) => void = () => undefined;
const KEPT_FILE = "kept.json";
let runner: (id: string, args: Args) => unknown = () => undefined;
let opener: (files: readonly HeadlessFile[]) => Promise<void> = async () => undefined;
const saveFormats = new Map<string, SaveFormat>();
let decoder: Decoder = () => undefined;

/** Adds fields to the state, or to part `field`. */
export function addStatePart(part: StatePart, field = ""): void {
	stateParts.push({ field, part });
}
/** Runs `start` as a session starts; `fresh` if new, not a restart. */
export function onSessionStart(start: (fresh: boolean) => void): void {
	starts.push(start);
}
/** Runs `end` as the tool closes for a restart; `crash` when the project was not closed. */
export function onSessionEnd(end: (crash: boolean) => void): void {
	ends.push(end);
}
/** Starts the features afresh, keeping `values` and `files` between sessions. */
export function startFeatures(
	values?: Record<string, unknown>,
	files = new Map<string, HeadlessFile>(),
): void {
	kept = new Map(Object.entries(values ?? {}));
	keptFiles = new Map(files);
	starting = true;
	try {
		for (const start of starts) start(values === undefined);
	} finally {
		starting = false;
	}
}
export const isStarting = () => starting;
/** Restarts in place keeping what lasts; `crash` skips closing. */
export function restartFeatures(crash = false): void {
	for (const end of ends) end(crash);
	startFeatures(Object.fromEntries(kept), keptFiles);
}
/** Keeps `value` under `key` between sessions. */
export function keep(key: string, value: unknown): void {
	kept.set(key, value);
	keeper(Object.fromEntries(kept));
}
export const keptValue = (key: string): unknown => kept.get(key);
/** Changes the settings `changes` names and keeps every setting between sessions. */
export function changePreferences(changes: Partial<Preferences>): void {
	setPreferences(changes);
	keep("preferences", { ...preferences });
}
/** Keeps `file` under `key`; none forgets it. */
export function keepFile(key: string, file: HeadlessFile | undefined): void {
	if (file) keptFiles.set(key, file);
	else keptFiles.delete(key);
	fileKeeper(key, file);
	keep(`file:${key}`, file?.name);
}
export const keptFile = (key: string): HeadlessFile | undefined => keptFiles.get(key);
async function filesIn(
	openware: Openware,
	values: Record<string, unknown>,
): Promise<Map<string, HeadlessFile>> {
	const named = Object.entries(values).flatMap(([key, name]) =>
		key.startsWith("file:") && typeof name === "string" ? [[key.slice(5), name]] : [],
	);
	const read = async ([key = "", name = ""]: string[]) => {
		const bytes = await openware.scratch.read(`kept-${key}`).catch(() => null);
		return bytes ? [[key, { name, bytes: new Uint8Array(bytes) }] as const] : [];
	};
	return new Map((await Promise.all(named.map(read))).flat());
}
/** Keeps what lasts between sessions in scratch storage, restoring it on restart. */
export async function keepInScratch(openware: Openware): Promise<void> {
	const stored = await openware.scratch.read(KEPT_FILE).catch(() => null);
	try {
		const values = stored ? JSON.parse(new TextDecoder().decode(stored)) : undefined;
		if (values) startFeatures(values, await filesIn(openware, values));
	} catch {
		// Unreadable: start as on first use.
	}
	const encoded = (values: Record<string, unknown>) =>
		new TextEncoder().encode(JSON.stringify(values));
	const ignore = () => undefined;
	keeper = (values) => void openware.scratch.write(KEPT_FILE, encoded(values)).catch(ignore);
	fileKeeper = (key, file) => {
		const path = `kept-${key}`;
		void (file ? openware.scratch.write(path, file.bytes) : openware.scratch.delete(path)).catch(
			ignore,
		);
	};
}
/** Connects how the session runs a command by id. */
export function connectRunner(run: typeof runner): void {
	runner = run;
}
/** Runs command `id` with `args`. */
export const runInSession = (id: string, args: Args = {}) => runner(id, args);
/** Connects how the session opens files. */
export function connectOpener(open: typeof opener): void {
	opener = open;
}
/** Opens files, e.g. a project file. */
export const openInSession = (files: readonly HeadlessFile[]) => opener(files);
/** Connects how the session decodes audio files in the formats other than WAV. */
export function connectDecoder(decode: Decoder): void {
	decoder = decode;
}
/** The decoding of `file` by the connected decoder, not started yet; undefined for a format it does not know. */
export const decodeInFormat = (file: HeadlessFile) => decoder(file);
/** Adds a save format written by `save`. */
export function addSaveFormat(format: string, save: SaveFormat): void {
	saveFormats.set(format, save);
}
export const saveFormat = (format: string): SaveFormat | undefined => saveFormats.get(format);
const featureFields = (field = ""): object =>
	Object.assign({}, ...stateParts.flatMap((each) => (each.field === field ? [each.part()] : [])));

/** Features' state with ids of commands whose controls are `disabled`; absent features omitted. */
export function sessionState(disabled: string[]): AudioState {
	const { selection, view } = project;
	const steps = historySteps().map(({ name, description }) => ({ name, description }));
	return {
		...featureFields(),
		project: {
			name: project.name,
			rate: project.rate,
			...gridProject(),
			...featureFields("project"),
		},
		tracks: project.tracks.map(waveTrack),
		selection: {
			start: selection.start,
			end: selection.end,
			low: selection.low ?? null,
			high: selection.high ?? null,
		},
		focus: focusIndex() < 0 ? null : focusIndex(),
		transport: transportState(selection.start),
		view: {
			start: view.start,
			end: view.end,
			width: view.width,
			...gridView(),
			...featureFields("view"),
		},
		history: { steps, current: historyStep() },
		lastEffect: lastEffect()?.effect.name ?? null,
		syncLock: syncLock(),
		disabled,
		problem: project.problem || null,
	} as unknown as AudioState;
}
