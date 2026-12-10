import { createSignal } from "solid-js";
import { type Command, command, runCommand } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { preferences } from "../../model/preferences.ts";
import {
	addTrack,
	type Clip,
	isAudio,
	project,
	setProject,
	type Track,
} from "../../model/project.ts";
import { selectTime } from "../../model/selection.ts";
import { addStatePart } from "../../model/session-parts.ts";
import { syncLockedTracks } from "../../model/sync-lock.ts";
import { closeUpLabels } from "./logic/close-up-labels.ts";
import { copySpan } from "./logic/copy-span.ts";
import { deleteSpan, type TrackAudio } from "./logic/delete-span.ts";
import { insertAudio } from "./logic/insert-audio.ts";
import { openUpLabels } from "./logic/open-up-labels.ts";

/** The audio cut or copied last, one piece per track it came from, in project order. */
const [clipboard, setClipboard] = createSignal<TrackAudio[]>([]);

const selectedTracks = () => project.tracks.filter((track) => track.selected);
const hasSelectedTime = () =>
	project.selection.end > project.selection.start && selectedTracks().length > 0;
const canPaste = () => clipboard().length > 0 && selectedTracks().length > 0;

function setAudio(id: number, audio: Partial<Track>): void {
	setProject("tracks", (track) => track.id === id, audio);
}

export function copy(): void {
	const { start, end } = project.selection;
	setClipboard(selectedTracks().map((track) => copySpan(track, start, end)));
}

/** Copies the selected tracks' audio in `regions` as one piece per track, gaps empty. */
export function copyRegions(regions: [number, number][]): void {
	const from = regions[0]?.[0] ?? 0;
	const to = regions.at(-1)?.[1] ?? from;
	const inRegions = (clip: Clip) =>
		regions.flatMap(([start, end]) => {
			const edges = [Math.max(clip.start, start - from), Math.min(clip.end, end - from)];
			const [first = 0, last = 0] = edges;
			return last > first ? [{ ...clip, start: first, end: last }] : [];
		});
	setClipboard(
		selectedTracks().map((track) => {
			const piece = copySpan(track, from, to);
			return { ...piece, clips: piece.clips.flatMap(inRegions) };
		}),
	);
}

/** Removes the selected audio and labels, sync-locked tracks too, closing up, the cursor left at the start. */
function removeSelected(): void {
	const { start, end } = project.selection;
	for (const track of syncLockedTracks()) {
		const labels = track.labels && { labels: closeUpLabels(track.labels, start, end) };
		const audio = deleteSpan(track, start, end, preferences.editingAClipCanMoveOtherClips);
		setAudio(track.id, { ...audio, ...labels });
	}
	selectTime(start, start);
}

function remove(): void {
	const { start, end } = project.selection;
	removeSelected();
	pushState(`Deleted ${(end - start).toFixed(2)} seconds at t=${start.toFixed(2)}`, "Delete");
}

/** Keeps each selected track's selected audio in a cut line at the selection's start; lines inside the cut go. */
function leaveCutLines(): void {
	const { start, end } = project.selection;
	for (const track of selectedTracks().filter(isAudio)) {
		const kept = (track.cutLines ?? []).filter((line) => line.at <= start || line.at >= end);
		const added = { at: start, ...copySpan(track, start, end) };
		setAudio(track.id, { cutLines: [...kept, added].sort((a, b) => a.at - b.at) });
	}
}

function cut(): void {
	copy();
	if (preferences.enableCutLines) leaveCutLines();
	removeSelected();
	pushState("Cut to the clipboard", "Cut");
}

/** A track's audio with the time from `from` to `to` replaced by `piece`, which starts at `from`. */
export const replaceSpan = (track: TrackAudio, from: number, to: number, piece: TrackAudio) =>
	insertAudio(deleteSpan(track, from, to), from, piece);

/** A sync-locked track a paste skips, kept in step: the replaced time out and `length` seconds in. */
function inStep(track: Track, [start, end]: [number, number], length: number): Partial<Track> {
	if (track.labels)
		return { labels: openUpLabels(closeUpLabels(track.labels, start, end), start, length) };
	const frames = Math.round(length * track.sampleRate);
	const channels = track.channels.map(() => new Float32Array(frames));
	return replaceSpan(track, start, end, { sampleRate: track.sampleRate, channels, clips: [] });
}

/** Pastes the clipboard at the selection's start into the selected tracks over selected time, and selects it. */
function paste(): void {
	const { start, end } = project.selection;
	const pieces = clipboard();
	const [first] = pieces;
	const length = (first?.channels[0]?.length ?? 0) / (first?.sampleRate ?? 1);
	for (const track of syncLockedTracks().filter((each) => !each.selected))
		setAudio(track.id, inStep(track, [start, end], length));
	selectedTracks().forEach((track, i) => {
		const piece = pieces[i];
		const asNewClips = preferences.alwaysPasteAudioAsNewClips;
		if (piece !== undefined)
			setAudio(track.id, insertAudio(deleteSpan(track, start, end), start, piece, asNewClips));
	});
	selectTime(start, start + length);
	pushState("Pasted from the clipboard", "Paste");
}

/** Copies the selected audio of each selected track to a new track at the end, at the same time. */
function duplicate(): void {
	const { start, end } = project.selection;
	for (const track of selectedTracks().filter(isAudio)) {
		const piece = copySpan(track, start, end);
		const empty = { ...piece, channels: piece.channels.map(() => new Float32Array()), clips: [] };
		const { channels, clips } = insertAudio(empty, start, piece);
		addTrack(track.name, track.sampleRate, channels, clips);
	}
	pushState("Duplicated", "Duplicate");
}

const deleteCommand = {
	...command("edit.delete", "Delete", "Ctrl+K", remove),
	enabled: hasSelectedTime,
};

/** The Edit menu's commands. */
export const editCommands: Command[] = [
	{ id: "edit.cut", name: "Cut", keys: "Ctrl+X", enabled: hasSelectedTime, run: cut },
	{ id: "edit.copy", name: "Copy", keys: "Ctrl+C", enabled: hasSelectedTime, run: copy },
	{ id: "edit.paste", name: "Paste", keys: "Ctrl+V", enabled: canPaste, run: paste },
	deleteCommand,
	{ ...command("edit.duplicate", "Duplicate", "Ctrl+D", duplicate), enabled: hasSelectedTime },
];

/** What was cut or copied last, as the session's state gives it, or null. */
function clipboardState() {
	const pieces = clipboard();
	const length = (pieces[0]?.channels[0]?.length ?? 0) / (pieces[0]?.sampleRate ?? 1);
	return pieces.length > 0 ? { length, tracks: pieces.map(() => "wave") } : null;
}
addStatePart(() => ({ clipboard: clipboardState() }));

/** Delete or Backspace in the track area, outside a text field, deletes the selected audio. */
export function deleteOnKey(event: KeyboardEvent): void {
	const key = event.key === "Delete" || event.key === "Backspace";
	if (!key || event.target instanceof HTMLInputElement || !hasSelectedTime()) return;
	event.preventDefault();
	runCommand(deleteCommand);
}
