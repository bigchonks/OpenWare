import { createSignal } from "solid-js";
import { type Args, type Command, command, enabledWhen } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { type Clip, isAudio, project, setProject, type Track } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";
import { placeAudio } from "../../shared/place-audio.ts";
import { timeStretch } from "../../shared/time-stretch.ts";

/** The frames, in samples, that stretch speech: shorter than the usual ones, as a voice's pitch changes faster. */
const VOICE_FRAME = 1024;

/** The values the dialog accepts for each setting, lowest and highest. */
const RANGES = {
	semitones: [-12, 12],
	cents: [-100, 100],
	speed: [10, 1000],
} as const;
type Setting = keyof typeof RANGES;

/** A clip and its track. */
export interface ClipAt {
	track: Track;
	clip: Clip;
}

/** A clip's pitch change in semitones, cents as hundredths, and its speed in percent. */
export const pitchOf = (clip: Clip) => clip.pitch ?? 0;
export const speedOf = (clip: Clip) => clip.speed ?? 100;
const changed = (clip: Clip) => pitchOf(clip) !== 0 || speedOf(clip) !== 100;
/** The whole semitones of a clip's pitch change, and the cents beyond them. */
export const semitonesOf = (clip: Clip) => Math.trunc(pitchOf(clip));
export const centsOf = (clip: Clip) => Math.round((pitchOf(clip) - semitonesOf(clip)) * 100);

/** The clip the Pitch and Speed dialog is open for: its track's id and its start, which no other clip there shares. */
const [dialogClip, setDialogClip] = createSignal<{ track: number; start: number }>();

const stopped = () => transport.state !== "Playing";

/** Whether `clip` holds the cursor or the selection reaches into it. */
function reached(clip: Clip): boolean {
	const { start, end } = project.selection;
	if (clip.start <= start) return start < clip.end;
	return clip.start < end;
}

/** The clips of the selected audio tracks that the selection reaches into or that hold the cursor. */
function selectedClips(): ClipAt[] {
	const tracks = project.tracks.filter((track) => track.selected && isAudio(track));
	return tracks.flatMap((track) => track.clips.filter(reached).map((clip) => ({ track, clip })));
}

/** A clip's pitch and speed, and whether changing them stretches its audio in the way suited to speech. */
interface Stretch {
	pitch: number;
	speed: number;
	voice: boolean;
}

/** The setting `name` that `args` gives, checked against its range, or `kept` when it leaves it out. */
function setting(args: Args, name: Setting, kept: number): number {
	const value = args[name];
	if (value === undefined) return kept;
	const [lowest, highest] = RANGES[name];
	const fits = typeof value === "number" && value >= lowest && value <= highest;
	if (!fits) throw new Error(`Choose ${name} from ${lowest} to ${highest}.`);
	return value;
}

/** Whether `args` asks to stretch the audio in the way suited to speech, or `kept` when it leaves it out. */
function voiceSetting(args: Args, kept: boolean): boolean {
	const value = args.optimizeForVoice;
	if (value === undefined) return kept;
	if (typeof value !== "boolean") throw new Error("Optimize for voice is either on or off.");
	return value;
}

/** The pitch, speed and way of stretching that `args` asks for `clip`, keeping what it leaves out. */
function wanted(clip: Clip, args: Args): Stretch {
	const semitones = setting(args, "semitones", semitonesOf(clip));
	const cents = setting(args, "cents", centsOf(clip));
	return {
		pitch: Math.round((semitones + cents / 100) * 100) / 100,
		speed: setting(args, "speed", speedOf(clip)),
		voice: voiceSetting(args, clip.voice === true),
	};
}

/** The sample of `track` at `time` seconds. */
const sampleAt = (track: Track, time: number) => Math.round(time * track.sampleRate);

/** The end `clip` has at the speed `to` gives, which must leave room before the next clip. */
function newEnd(track: Track, clip: Clip, to: Stretch): number {
	if (to.speed === speedOf(clip)) return clip.end;
	const end = clip.start + ((clip.end - clip.start) * speedOf(clip)) / to.speed;
	const next = track.clips.find((each) => each.start >= clip.end);
	if (next !== undefined && end > next.start)
		throw new Error("There is not enough room before the next clip to slow this clip down.");
	return end;
}

/** The track with `clip` at the pitch and speed `to` gives: its audio stretched from what it holds now to match, its start kept. */
function restretched(track: Track, clip: Clip, to: Stretch): Partial<Track> {
	const end = newEnd(track, clip, to);
	const clips = track.clips.map((each) => (each === clip ? { ...each, ...to, end } : each));
	const factor = 2 ** ((to.pitch - pitchOf(clip)) / 12);
	if (end === clip.end && factor === 1) return { clips };
	const clear: [number, number] = [sampleAt(track, clip.start), sampleAt(track, clip.end)];
	const length = sampleAt(track, end) - clear[0];
	const frame = to.voice ? VOICE_FRAME : undefined;
	const stretch = (samples: Float32Array) =>
		timeStretch(samples.slice(...clear), length, factor, frame);
	const parts = track.channels.map(stretch);
	return { channels: placeAudio(track.channels, { clear, parts, at: clear[0] }), clips };
}

/** Sets a clip's pitch and speed to `to`. */
const setStretch = ({ track, clip }: ClipAt, to: Stretch) =>
	setProject("tracks", (each) => each.id === track.id, restretched(track, clip, to));

/** The clip a command names directly by its track's and its own index, else the first the selection is in. */
function namedOrSelected(args: Args): ClipAt | undefined {
	if (args.track === undefined) return selectedClips()[0];
	const track = project.tracks[Number(args.track)];
	const clip = track?.clips[Number(args.clip ?? 0)];
	if (track === undefined || clip === undefined || !isAudio(track)) return undefined;
	return { track, clip };
}

function pitchSpeed(args: Args): void {
	const target = namedOrSelected(args);
	if (target === undefined) throw new Error("Select a clip to change its pitch and speed.");
	const to = wanted(target.clip, args);
	const { clip } = target;
	const same = to.pitch === pitchOf(clip) && to.speed === speedOf(clip);
	if (same && to.voice === (clip.voice === true)) return;
	setStretch(target, to);
	pushState(`Set the clip's pitch to ${to.pitch} and its speed to ${to.speed}%`, "Pitch and Speed");
}

/** Moves the pitch of a clip by `by` semitones, unless that takes it beyond 12. */
function shiftClip(at: ClipAt, by: number): void {
	const semitones = semitonesOf(at.clip) + by;
	if (Math.abs(semitones) <= 12) setStretch(at, wanted(at.clip, { semitones }));
}

/** Moves the pitch of the selected clips by `by` semitones as one undo step named `name`, described by `done`. */
const shift = (by: number, name: string, done: string) => () => {
	const clips = selectedClips();
	if (clips.length === 0) throw new Error(`Select a clip to use ${name}.`);
	for (const each of clips) shiftClip(each, by);
	pushState(done, name);
};

/** Resets the pitch and speed of the selected clips that have one, keeping them in their audio, which holds them already. */
function render(): void {
	const clips = selectedClips().filter((each) => changed(each.clip));
	if (clips.length === 0) throw new Error("No selected clip has its pitch or speed changed.");
	for (const { track, clip } of clips) {
		const ofTrack = (each: Track) => each.id === track.id;
		const ofClip = (each: Clip) => each.start === clip.start;
		setProject("tracks", ofTrack, "clips", ofClip, { pitch: 0, speed: 100 });
	}
	pushState("Rendered the clip's pitch and speed", "Render Pitch and Speed");
}

/** Opens the Pitch and Speed dialog for `clip`. */
export const openDialog = ({ track, clip }: ClipAt) =>
	setDialogClip({ track: track.id, start: clip.start });
export const closeDialog = () => setDialogClip(undefined);

/** The clip the Pitch and Speed dialog is open for, with its track's index and its own, while it is open. */
export function dialogTarget() {
	const at = dialogClip();
	const trackIndex = project.tracks.findIndex((each) => each.id === at?.track);
	const track = project.tracks[trackIndex];
	const index = track?.clips.findIndex((each) => each.start === at?.start) ?? -1;
	const clip = track?.clips[index];
	if (track === undefined || clip === undefined) return undefined;
	return { track, clip, indices: { track: trackIndex, clip: index } };
}

/** The Clip menu's Pitch and Speed, which opens the dialog for its clip. */
export const pitchSpeedItem = (track: Track, clip: Clip): Command => ({
	name: "Pitch and Speed",
	enabled: stopped,
	run: () => openDialog({ track, clip }),
});

export const pitchSpeedCommand = {
	...command("clip.pitch-speed", "Pitch and Speed", undefined, pitchSpeed),
	enabled: stopped,
};
const RAISED = "Raised the clip pitch by a semitone";
const LOWERED = "Lowered the clip pitch by a semitone";
const someSelected = () => stopped() && selectedClips().length > 0;
const someChanged = () => stopped() && selectedClips().some((each) => changed(each.clip));

/** The Pitch and Speed items of Edit > Audio Clips: the dialog for the selected clip, Pitch Up, Pitch Down and Render. */
export const pitchSpeedMenu: Command[] = [
	{
		name: "Pitch and Speed",
		keys: "Ctrl+Shift+P",
		enabled: someSelected,
		run: () => {
			const [first] = selectedClips();
			if (first !== undefined) openDialog(first);
		},
	},
	...enabledWhen(someSelected, [
		command("clip.pitch-up", "Pitch Up", "Alt+ArrowUp", shift(1, "Pitch Up", RAISED)),
		command("clip.pitch-down", "Pitch Down", "Alt+ArrowDown", shift(-1, "Pitch Down", LOWERED)),
	]),
	...enabledWhen(someChanged, [
		command("clip.render-pitch-speed", "Render Pitch and Speed", undefined, render),
	]),
];

export const commands: Command[] = [pitchSpeedCommand, ...pitchSpeedMenu];
