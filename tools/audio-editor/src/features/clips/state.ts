import { createSignal } from "solid-js";
import { type Args, type Command, command, enabledWhen, runCommand } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { addTrack, type Clip, project, setProject, type Track } from "../../model/project.ts";
import { selectTime, selectTracks } from "../../model/selection.ts";
import { transport } from "../../model/transport.ts";
import { joinClips } from "./logic/join-clips.ts";
import { partitionClips } from "./logic/partition-clips.ts";
import { silentRuns } from "./logic/silent-runs.ts";
import { splitClips } from "./logic/split-clips.ts";

/** The shortest digital silence Detach at Silences removes, in seconds, so that a zero crossing is not one. */
const SHORTEST_SILENCE = 0.01;

/** The clip whose name is being edited in its title bar: its track and its start, which no other clip there shares. */
const [renaming, setRenaming] = createSignal<{ track: number; start: number }>();

type Change = (track: Track) => Partial<Track>;

const selectedTracks = () => project.tracks.filter((track) => track.selected);
const stopped = () => transport.state !== "Playing";
const canEdit = () => stopped() && selectedTracks().length > 0;
const hasSelectedTime = () => canEdit() && project.selection.end > project.selection.start;
const holdsSelection = (clip: Clip) =>
	clip.start <= project.selection.start && project.selection.end <= clip.end;
/** The clips of the selected tracks that hold the selection, which Rename Clip names. */
const selectedClips = () =>
	selectedTracks().flatMap((track) =>
		track.clips.filter(holdsSelection).map((clip) => ({ track: track.id, start: clip.start })),
	);

/** Changes the tracks as one undo step named after `command`. */
function changeTracks(command: string, tracks: Track[], change: Change): void {
	for (const track of tracks) setProject("tracks", (each) => each.id === track.id, change(track));
	pushState(command, command);
}

/** Runs `change` on the selected tracks as one undo step named after `command`. */
const onSelected = (command: string, change: Change) => () =>
	changeTracks(command, selectedTracks(), change);

const splitAtSelection = (clips: readonly Clip[]) =>
	splitClips(splitClips(clips, project.selection.start), project.selection.end);
const split: Change = (track) => ({ clips: splitAtSelection(track.clips) });
const join: Change = (track) => joinClips(track, project.selection.start, project.selection.end);

/** Removes the digital silence inside the selection, leaving the audio around it as separate clips. */
const detach: Change = ({ channels, clips, sampleRate }) => {
	const sample = (time: number) => Math.round(time * sampleRate);
	const { start, end } = project.selection;
	const runs = silentRuns(channels, sample(start), sample(end), sample(SHORTEST_SILENCE));
	return {
		clips: runs.reduce(
			(kept, [from, to]) => partitionClips(kept, from / sampleRate, to / sampleRate)[1],
			[...clips],
		),
	};
};

/** Moves the selected audio of each selected track into a new track at the same time, leaving a gap. */
function splitNew(): void {
	const { start, end } = project.selection;
	for (const track of selectedTracks()) {
		const [inside, outside] = partitionClips(track.clips, start, end);
		setProject("tracks", (each) => each.id === track.id, { clips: outside });
		addTrack(track.name, track.sampleRate, [...track.channels], inside);
	}
	pushState("Split New", "Split New");
}

/** The clip named directly by its track's index and its own, as its Clip menu names it. */
function namedClip({ track, clip }: Args) {
	const owner = project.tracks[Number(track)];
	const found = owner?.clips[Number(clip)];
	return owner && found && { track: owner, clip: found };
}

/** The indices of a clip and its track, by which commands name it. */
const indicesOf = (track: Track, clip: Clip) => ({
	track: project.tracks.findIndex((each) => each.id === track.id),
	clip: track.clips.findIndex((each) => each.start === clip.start),
});

/** Splits `clip` alone at the cursor or the selection's edges. */
const splitOne =
	(clip: Clip): Change =>
	(track) => ({
		clips: track.clips.flatMap((part) =>
			part.start === clip.start ? splitAtSelection([part]) : [part],
		),
	});

/** Splits the clip named directly, else the clips of the selected tracks. */
function splitNamedOrSelected(args: Args): void {
	const named = namedClip(args);
	if (named === undefined) changeTracks("Split", selectedTracks(), split);
	else changeTracks("Split", [named.track], splitOne(named.clip));
}

/** Renames the clip named directly, else the clips that hold the selection on the selected tracks. */
function rename({ name, ...args }: Args): void {
	const named = namedClip(args);
	const targets = named ? [{ track: named.track.id, start: named.clip.start }] : selectedClips();
	for (const target of targets) {
		const ofTrack = (track: Track) => track.id === target.track;
		setProject(
			"tracks",
			ofTrack,
			"clips",
			(clip) => clip.start === target.start,
			"name",
			String(name),
		);
	}
	pushState(`Renamed a clip to ${String(name)}`, "Rename Clip");
}

/** Selects exactly a clip's time, on its track alone. */
function selectClip(args: Args): void {
	const named = namedClip(args);
	if (named === undefined) return;
	selectTracks([named.track.id]);
	selectTime(named.clip.start, named.clip.end);
}

const splitCommand = {
	...command("clip.split", "Split", "Ctrl+I", splitNamedOrSelected),
	enabled: stopped,
};
const renameCommand = command("clip.rename", "Rename Clip", undefined, rename);
const selectClipCommand = command("select.clip", "Select Clip", undefined, selectClip);
const detachSelected = onSelected("Detach at Silences", detach);

/** Edit > Audio Clips. */
export const clipCommands: Command[] = [
	splitCommand,
	...enabledWhen(hasSelectedTime, [command("clip.split-new", "Split New", undefined, splitNew)]),
	...enabledWhen(canEdit, [command("clip.join", "Join", "Ctrl+J", onSelected("Join", join))]),
	...enabledWhen(hasSelectedTime, [
		command("clip.detach-at-silences", "Detach at Silences", undefined, detachSelected),
	]),
	{
		name: "Rename Clip",
		keys: "Ctrl+F2",
		enabled: () => selectedClips().length > 0,
		run: () => setRenaming(selectedClips()[0]),
	},
];

export const commands: Command[] = [...clipCommands, renameCommand, selectClipCommand];

/** A clip's own commands in its Clip menu, acting on it and its track. */
export function clipMenuCommands(track: Track, clip: Clip): Command[] {
	return [
		{
			name: "Split Clip",
			enabled: stopped,
			run: () => runCommand(splitCommand, indicesOf(track, clip)),
		},
		{ name: "Join Clips", enabled: stopped, run: () => changeTracks("Join", [track], join) },
		{ name: "Rename Clip", run: () => setRenaming({ track: track.id, start: clip.start }) },
	];
}

export function isRenaming(track: Track, clip: Clip): boolean {
	return renaming()?.track === track.id && renaming()?.start === clip.start;
}

/** Stops editing a clip's name, keeping `name` as one undo step, or the old name when there is none. */
export function finishRenaming(name?: string): void {
	const target = renaming();
	setRenaming(undefined);
	const track = project.tracks.find((each) => each.id === target?.track);
	const clip = track?.clips.find((each) => each.start === target?.start);
	if (track && clip && name !== undefined)
		runCommand(renameCommand, { name, ...indicesOf(track, clip) });
}

/** The time on the timeline where `event` happened over the content of `track`, and the clip there, if one is. */
function pointedAt(event: MouseEvent, track: Track): { time: number; clip: Clip | undefined } {
	const area = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const { start, end } = project.view;
	const time = start + ((event.clientX - area.left) / area.width) * (end - start);
	return { time, clip: track.clips.find((each) => each.start <= time && time <= each.end) };
}

/** A double-click inside a clip selects exactly its time, on its track alone. */
export function selectClipAt(event: MouseEvent, track: Track): void {
	const { clip } = pointedAt(event, track);
	if (clip !== undefined) runCommand(selectClipCommand, indicesOf(track, clip));
}

/** What the right-click menu of a track's audio takes from other features. */
interface AudioMenuParts {
	/** Edit > Cut and Copy, which act on the selection. */
	take: Command[];
	/** Edit > Paste. */
	paste: Command[];
	/** What a clip's menu holds after the clip's own commands. */
	clip: (track: Track, clip: Clip) => Command[];
	/** What the menu ends with, on a clip or not. */
	last: Command[];
}

/** `each` on the whole of `clip`, which is selected first, as its menu runs Cut and Copy while the selection lies elsewhere. */
const onClip = (track: Track, clip: Clip, each: Command): Command => ({
	name: each.name,
	...(each.keys === undefined ? {} : { keys: each.keys }),
	enabled: stopped,
	run: () => {
		runCommand(selectClipCommand, indicesOf(track, clip));
		runCommand(each);
	},
});

/** Whether `track` is selected and `time` lies inside the selected time. */
const inSelection = (track: Track, time: number) =>
	track.selected &&
	project.selection.end > project.selection.start &&
	project.selection.start <= time &&
	time <= project.selection.end;

/** The menu a right-click at `event` on the audio of `track` opens. Over a clip it is the Clip menu, whose Cut and Copy take the selection when the click is inside it and the whole clip otherwise; elsewhere it is Paste. Then `parts.last` in both cases. */
export function audioMenuAt(event: MouseEvent, track: Track, parts: AudioMenuParts): Command[] {
	const { time, clip } = pointedAt(event, track);
	if (clip === undefined) return [...parts.paste, ...parts.last];
	const take = inSelection(track, time)
		? parts.take
		: parts.take.map((each) => onClip(track, clip, each));
	return [
		...take,
		...parts.paste,
		...clipMenuCommands(track, clip),
		...parts.clip(track, clip),
		...parts.last,
	];
}
