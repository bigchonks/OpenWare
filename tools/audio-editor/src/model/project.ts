import type { AudioSpectrogramSettings } from "@openware/tool-sdk/headless";
import { createStore, produce } from "solid-js/store";
import type { EnvelopePoint } from "../shared/enveloped.ts";
import type { VerticalScale } from "./vertical-scale.ts";

/** A label: its text and times; a point label starts and ends at once. */
export interface Label {
	text: string;
	start: number;
	end: number;
}

/** A block of audio on a track, in seconds on the timeline. */
export interface Clip {
	name: string;
	start: number;
	end: number;
	/** The clip's speed in percent when stretching changed it; 100 when left out. */
	speed?: number;
	/** The clip's pitch change in semitones, with cents as hundredths, already heard in its audio; 0 when left out. */
	pitch?: number;
	/** Whether changing the clip's pitch and speed stretches its audio in the way suited to speech. */
	voice?: boolean;
	/** The volume envelope's points in time order; full level throughout when left out. */
	envelope?: EnvelopePoint[];
}

/** Audio Cut removed while Enable cut lines was on, held at the time it was cut from. */
interface CutLine extends Pick<Track, "sampleRate" | "channels" | "clips"> {
	at: number;
}

/** A track: an audio track's samples, one array per channel, and the clips that place them, or a label track. */
export interface Track {
	id: number;
	name: string;
	sampleRate: number;
	channels: Float32Array[];
	clips: Clip[];
	selected: boolean;
	/** The track's height in pixels while it is not collapsed to a thin row. */
	height: number;
	collapsed: boolean;
	/** The Gain slider in dB, and the Pan slider in percent from -100 (left) to 100 (right). */
	gain: number;
	pan: number;
	mute: boolean;
	solo: boolean;
	/** How the track stores its samples, and which of the four Wave Color instruments draws it, from 0. */
	format: "pcm16" | "pcm24" | "float32";
	color: number;
	/** A label track's labels, or a note track's notes by MIDI note number (60 is C4), in time order; an audio track has neither. */
	labels?: Label[];
	notes?: { pitch: number; start: number; end: number }[];
	/** An audio track's cut lines in time order. */
	cutLines?: CutLine[];
	/** An audio track's vertical scale; Linear (amp) at its full range when left out. */
	scale?: VerticalScale;
	/** An audio track's realtime effects, top first, heard in playback and export unless Enable effects is off. */
	realtimeEffects?: { name: string; enabled: boolean; settings: Record<string, unknown> }[];
	realtimeOff?: boolean;
	/** A time track's speed envelope in percent, points in time order, and its range, scale and interpolation. */
	points?: { time: number; speed: number }[];
	speedRange?: { lower: number; upper: number; logScale: boolean; logInterpolation: boolean };
	/** How an audio track is drawn: as a spectrogram, or both while Multi-view is on, the waveform above taking `split` of the height (half when left out), else as a waveform; its Spectrogram Settings that differ from the defaults, and the band in Hz its spectrogram scale is zoomed to. */
	view?: "spectrogram" | "multi" | undefined;
	split?: number;
	spectrogram?: Partial<AudioSpectrogramSettings>;
	band?: number[] | undefined;
}

interface Project {
	/** The name of the project file it was saved as or opened from, without the extension; empty before then. */
	name: string;
	rate: number;
	tracks: Track[];
	/** The times at the left and right edges of the track area, and the size in pixels of its tracks' content. */
	view: { start: number; end: number; width: number; height: number };
	/** The selected time on the selected tracks, the cursor when both ends are equal, and the selected frequencies in Hz, each edge left out while not set. */
	selection: { start: number; end: number; low?: number | undefined; high?: number | undefined };
	/** The id of the track with the keyboard focus; no track has it while it matches none. */
	focus: number;
	problem: string;
	/** The metadata tags exports write into the file, by name: ARTIST, TITLE, ALBUM, TRACKNUMBER, YEAR, GENRE and COMMENTS, then those added by name. */
	tags: Tags;
}

/** Metadata tags, each its name and value, in the order the Edit Metadata Tags dialog lists them. */
export type Tags = readonly (readonly [name: string, value: string])[];

const [project, setProject] = createStore<Project>({
	name: "",
	rate: 44100,
	tracks: [],
	view: { start: 0, end: 1, width: 1, height: 1 },
	selection: { start: 0, end: 0 },
	focus: 0,
	problem: "",
	tags: [],
});

/** The tags a new project starts with, which Set Default in Edit Metadata Tags chooses. */
let startingTags: Tags = [];
/** Makes `tags` the tags each new project starts with. */
export function setStartingTags(tags: Tags): void {
	startingTags = [...tags];
}
/** The tags a new project starts with. */
export const tagsOfNewProject = (): Tags => [...startingTags];

let nextId = 1;

/** A new track's height in pixels, as in the desktop editor. */
const TRACK_HEIGHT = 150;
/** A new track's Gain, Pan, Mute and Solo. */
const UNMIXED = { gain: 0, pan: 0, mute: false, solo: false };
/** A new track's sample format and Wave Color. */
const LOOK = { format: "float32", color: 0 } as const;

/** The time the project's last clip ends. */
export function projectEnd(): number {
	return Math.max(0, ...project.tracks.flatMap((track) => track.clips.map((clip) => clip.end)));
}

/** A new track, not yet in the project, by default holding one clip from 0 s. */
export function newTrack(
	name: string,
	sampleRate: number,
	channels: Float32Array[],
	clips: Clip[] = [{ name, start: 0, end: (channels[0]?.length ?? 0) / sampleRate }],
): Track {
	return {
		id: nextId++,
		name,
		sampleRate,
		channels,
		clips,
		selected: false,
		height: TRACK_HEIGHT,
		collapsed: false,
		...UNMIXED,
		...LOOK,
	};
}

/** Adds a new track at the end, as `newTrack` makes it; a project without audio is fitted to it. */
export function addTrack(...made: Parameters<typeof newTrack>): void {
	const hadAudio = projectEnd() > 0;
	setProject(
		produce((draft) => {
			draft.tracks.push(newTrack(...made));
		}),
	);
	if (!hadAudio && projectEnd() > 0) setProject("view", { start: 0, end: projectEnd() });
}

/** Adds a label track named `name` holding `labels` at the end, and returns its id. */
export function addLabelTrack(name: string, labels: Label[] = []): number {
	const track = { ...newTrack(name, project.rate, [], []), labels };
	setProject("tracks", (tracks) => [...tracks, track]);
	return track.id;
}

/** A track's channel from `start` to `end` as it sounds: its clips' samples, silence between them. */
export function audibleSamples(track: Track, channel: number, [start, end]: number[]) {
	const [first = 0, last = 0] = [start, end].map((t) => Math.round((t ?? 0) * track.sampleRate));
	const out = new Float32Array(Math.max(0, last - first));
	for (const clip of track.clips) {
		const from = Math.max(first, Math.round(clip.start * track.sampleRate));
		const to = Math.min(last, Math.round(clip.end * track.sampleRate));
		if (to > from) out.set(track.channels[channel]?.subarray(from, to) ?? [], from - first);
	}
	return out;
}

/** A track from `start` to `end` as it sounds, its channels averaged into one. */
export function audibleMono(track: Track, span: number[]): Float32Array {
	const channels = track.channels.map((_, channel) => audibleSamples(track, channel, span));
	const sum = (i: number) => channels.reduce((total, samples) => total + (samples[i] ?? 0), 0);
	return (channels[0] ?? new Float32Array()).map((_, i) => sum(i) / channels.length);
}

/** Whether a track holds audio, which a label, time or note track does not. */
export const isAudio = (track: Track) => !(track.labels || track.points || track.notes);
let hearing = (track: Track) => track;
/** Makes playback and export hear each track as `hear` gives it, such as through its realtime effects. */
export function hearThrough(hear: (track: Track) => Track): void {
	hearing = hear;
}
let warping = (mix: Float32Array[], _rate: number, _start: number) => mix;
/** Makes export play a mix from `start` at `rate` as `warp` gives it, such as at a time track's speed. */
export function warpThrough(warp: typeof warping): void {
	warping = warp;
}
export const warped = (...args: Parameters<typeof warping>) => warping(...args);
/** `track` as playback and export hear it, such as through its realtime effects, whether or not it is muted. */
export const heard = (track: Track) => hearing(track);
/** The tracks heard in playback and export: the soloed ones while any is, else all, leaving out the muted. */
export function audibleTracks(): Track[] {
	const soloed = project.tracks.filter((track) => track.solo);
	return (soloed.length > 0 ? soloed : project.tracks)
		.filter((track) => isAudio(track) && !track.mute)
		.map(hearing);
}
/** The position of the track with the keyboard focus, -1 while none has it. */
export const focusIndex = () => project.tracks.findIndex((track) => track.id === project.focus);
/** Shows a problem as an alert, or clears it with an empty message. */
export function reportProblem(message: string): void {
	setProject("problem", message);
}
/** Runs `action`, keeping the problem it meets in the state until the next call. */
export async function reporting<T>(action: () => T | Promise<T>): Promise<T> {
	reportProblem("");
	try {
		return await action();
	} catch (error) {
		reportProblem(error instanceof Error ? error.message : String(error));
		throw error;
	}
}

export { project, setProject };
