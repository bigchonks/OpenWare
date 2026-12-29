import { createSignal } from "solid-js";
import { type Command, command, runOnTrack, trackCommand, trackItem } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { followDrag } from "../../model/pointer-drag.ts";
import { preferences } from "../../model/preferences.ts";
import { addTrack, project, setProject, type Track } from "../../model/project.ts";
import { selectTracks } from "../../model/selection.ts";
import { transport } from "../../model/transport.ts";
import { nextTrackName } from "../../shared/next-track-name.ts";

/** The track the Set Track Name dialog renames; the dialog is open while there is one. */
const [renaming, setRenaming] = createSignal<Track>();

const notPlaying = () => transport.state !== "Playing";
const indexOf = (track: Track) => project.tracks.findIndex((each) => each.id === track.id);
const isTrack = (track: Track) => (each: Track) => each.id === track.id;

/** Adds an empty track of `count` channels at the end, named after the default track name, and selects it alone. */
function addEmptyTrack(count: number, kind: string): void {
	const taken = project.tracks.map((track) => track.name);
	const channels = Array.from({ length: count }, () => new Float32Array(0));
	addTrack(nextTrackName(preferences.defaultAudioTrackName, taken), project.rate, channels, []);
	selectTracks(project.tracks.slice(-1).map((track) => track.id));
	pushState(`Created new ${kind} track`, "New Track");
}

/** Tracks > Add New's commands. */
export const addTrackCommands: Command[] = [
	command("tracks.add-mono", "Mono Track", undefined, () => addEmptyTrack(1, "mono")),
	command("tracks.add-stereo", "Stereo Track", undefined, () => addEmptyTrack(2, "stereo")),
];

function removeTracks(gone: (track: Track) => boolean, description: string): void {
	setProject("tracks", (tracks) => tracks.filter((track) => !gone(track)));
	pushState(description, "Remove Track");
}

/** Tracks > Remove Tracks, which removes the selected tracks. */
export const removeTracksCommand: Command = {
	id: "tracks.remove",
	name: "Remove Tracks",
	enabled: () => notPlaying() && project.tracks.some((track) => track.selected),
	run: () => removeTracks((track) => track.selected, "Removed selected tracks"),
};

/** Removes `track`, as its Delete track button does. */
export function deleteTrack(track: Track): void {
	runOnTrack(deleteCommand, track);
}

/** Moves `track` to the position `to` in the project, as one undo step; `how` says where, such as Up. */
function moveTrack(track: Track, to: number, how: string): void {
	const from = indexOf(track);
	if (from < 0 || from === to) return;
	setProject("tracks", (tracks) => {
		const order = tracks.filter((each) => each.id !== track.id);
		order.splice(to, 0, ...tracks.slice(from, from + 1));
		return order;
	});
	pushState(`Moved '${track.name}' ${how}`, "Move Track");
}

/** The position of the track drawn at the height `y` in the window: the first whose bottom lies below it, else the last. */
function trackIndexAt(y: number): number {
	const groups = Array.from(document.querySelectorAll("[data-track-id]"));
	const at = groups.findIndex((group) => group.getBoundingClientRect().bottom > y);
	return at < 0 ? groups.length - 1 : at;
}

/**
 * Dragging a track's name button up or down moves the track to where the pointer is released. The
 * button captures the pointer, so a release outside the tool still ends the drag.
 */
export function startDraggingTrack(event: PointerEvent, track: Track): void {
	if (event.button !== 0) return;
	(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	const drop = (up: PointerEvent) =>
		runOnTrack(dragCommand, track, { to: trackIndexAt(up.clientY) });
	followDrag(event, { drop });
}

/** Gives `track` the name `name`, as one undo step. */
function setTrackName(track: Track, name: string): void {
	const old = track.name;
	if (name === old) return;
	setProject("tracks", isTrack(track), "name", name);
	pushState(`Renamed '${old}' to '${name}'`, "Name Change");
}

const last = () => project.tracks.length - 1;
/** A move of the Track menu, which takes a track at the position `from` to the one `to` gives. */
const move = (id: string, how: string, to: (from: number) => number) => ({
	to,
	command: trackCommand(`track.move-${id}`, `Move Track ${how}`, (track) =>
		moveTrack(track, to(indexOf(track)), how),
	),
});
const moveCommands = [
	move("up", "Up", (from) => Math.max(0, from - 1)),
	move("down", "Down", (from) => Math.min(last(), from + 1)),
	move("top", "to Top", () => 0),
	move("bottom", "to Bottom", last),
];
const deleteCommand = trackCommand("track.delete", "Delete track", (track) =>
	removeTracks(isTrack(track), `Removed track '${track.name}'`),
);
const renameCommand = trackCommand("track.rename", "Rename Track", (track, { name }) =>
	setTrackName(track, String(name)),
);
/** Moves a track to the position `to`, as dragging its name does. */
const dragCommand = trackCommand("track.move", "Move Track", (track, args) => {
	const to = Math.min(Math.max(0, Number(args.to)), last());
	moveTrack(track, to, to < indexOf(track) ? "Up" : "Down");
});
/** Swaps a stereo track's left and right channels; a mono track has none to swap. */
const swapCommand = {
	...trackCommand("track.swap-channels", "Swap Stereo Channels", (track) => {
		if (track.channels.length !== 2) return;
		setProject("tracks", isTrack(track), "channels", (channels) => [...channels].reverse());
		pushState(`Swapped channels in '${track.name}'`, "Swap Channels");
	}),
	enabled: notPlaying,
};
/** The moves of the focused track and its deletion, which Extra > Track holds. */
export const focusedTrackCommands = [...moveCommands.map((each) => each.command), deleteCommand];
export const commands: Command[] = [
	...addTrackCommands,
	swapCommand,
	removeTracksCommand,
	deleteCommand,
	renameCommand,
	...moveCommands.map((each) => each.command),
	dragCommand,
];
/** Renames `track`, as OK in Set Track Name does. */
const renameTrack = (track: Track, name: string) => runOnTrack(renameCommand, track, { name });
/** The Track menu of `track`: Rename Track and the moves, then Swap Stereo Channels, for a stereo track. */
export function trackMenuCommands(track: Track): Command[] {
	const moves = moveCommands.map(({ to, command }) => ({
		name: command.name,
		enabled: () => to(indexOf(track)) !== indexOf(track),
		run: () => runOnTrack(command, track),
	}));
	const swap = trackItem(track, swapCommand, ({ channels }) => channels.length === 2);
	return [{ name: "Rename Track", run: () => setRenaming(track) }, ...moves, swap];
}

export { renameTrack, renaming, setRenaming };
