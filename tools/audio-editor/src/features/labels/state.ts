import { createSignal } from "solid-js";
import { type Args, type Command, command, runCommand } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import {
	addLabelTrack,
	isAudio,
	type Label,
	project,
	setProject,
	type Track,
} from "../../model/project.ts";
import { selectTime, selectTracks } from "../../model/selection.ts";
import { transport } from "../../model/transport.ts";
import { nextTrackName } from "../../shared/next-track-name.ts";
import { t } from "../../text.ts";

/** A label's group name: its text and span. */
export function labelName({ text, start, end }: Label): string {
	const [from, to] = [start.toFixed(3), end.toFixed(3)];
	if (from === to) return t("{name}, {time} s", { name: text, time: from });
	return t("{name}, {start} to {end} s", { name: text, start: from, end: to });
}

function adjacentLabel(
	labels: readonly Label[],
	time: number,
	direction: 1 | -1,
): Label | undefined {
	const sorted = [...labels].sort((a, b) => a.start - b.start);
	if (direction > 0) return sorted.find((label) => label.start > time);
	return sorted.filter((label) => label.start < time).at(-1);
}

function withLabel(labels: readonly Label[], label: Label): { labels: Label[]; index: number } {
	const later = labels.findIndex((each) => each.start > label.start);
	const index = later < 0 ? labels.length : later;
	return { labels: [...labels.slice(0, index), label, ...labels.slice(index)], index };
}

const [editing, setEditing] = createSignal<{ track: number; label: number }>();

const labelTracks = () => project.tracks.filter((track) => !isAudio(track));
const isTrack = (id: number) => (track: Track) => track.id === id;
const addEmptyLabelTrack = () =>
	addLabelTrack(
		nextTrackName(
			"Labels",
			project.tracks.map((track) => track.name),
		),
	);

/** Adds a label from `start` to `end` for typing, on the selected label track, else a new one. */
function addLabel(start: number, end: number, { text = "" }: Args): void {
	const tracks = labelTracks();
	const id = (tracks.find((track) => track.selected) ?? tracks[0])?.id ?? addEmptyLabelTrack();
	const labels = project.tracks.find(isTrack(id))?.labels ?? [];
	const added = withLabel(labels, { text: String(text), start, end });
	setProject("tracks", isTrack(id), "labels", added.labels);
	setEditing({ track: id, label: added.index });
	pushState("Added label", "Add Label");
}

function setLabel({ track, label, text, start, end }: Args): void {
	const labels = project.tracks[Number(track)]?.labels;
	const old = labels?.[Number(label)];
	if (labels === undefined || old === undefined) return;
	const [a, b] = [Number(start ?? old.start), Number(end ?? old.end)];
	const changed = {
		text: String(text ?? old.text),
		start: Math.max(0, Math.min(a, b)),
		end: Math.max(0, a, b),
	};
	const rest = labels.filter((_, index) => index !== Number(label));
	setProject("tracks", Number(track), "labels", withLabel(rest, changed).labels);
	pushState(`Edited label '${changed.text}'`, "Edit Label");
}

function moveToLabel(direction: 1 | -1): void {
	const labels = labelTracks().flatMap((track) => track.labels ?? []);
	const found = adjacentLabel(labels, project.selection.start, direction);
	if (found !== undefined) selectTime(found.start, found.end);
}

const setCommand = command("label.set", "Edit Label", undefined, setLabel);
export const addLabelTrackCommand = command("tracks.add-label", "Label Track", undefined, () => {
	selectTracks([addEmptyLabelTrack()]);
	pushState("Created new label track", "New Track");
});
export const labelMenu: Command[] = [
	command("label.add", "Add Label at Selection", "Ctrl+B", (args) =>
		addLabel(project.selection.start, project.selection.end, args),
	),
	{
		...command("label.add-at-playback", "Add Label at Playback Position", "Ctrl+M", (args) =>
			addLabel(transport.position, transport.position, args),
		),
		enabled: () => transport.state === "Playing",
	},
];
/** Selecting the time of the previous or next label, which Extra > Selection holds. */
export const labelMoves: Command[] = [
	command("select.previous-label", "Move to Previous Label", "Alt+ArrowLeft", () =>
		moveToLabel(-1),
	),
	command("select.next-label", "Move to Next Label", "Alt+ArrowRight", () => moveToLabel(1)),
];
export const commands: Command[] = [...labelMenu, setCommand, addLabelTrackCommand, ...labelMoves];

export const startEditing = (track: Track, label: number) => setEditing({ track: track.id, label });
export const isEditing = (track: Track, label: number) =>
	editing()?.track === track.id && editing()?.label === label;

/** Closes the label being typed, keeping `text`, or dropping the label with none. */
export function stopEditing(text?: string): void {
	const at = editing();
	setEditing(undefined);
	const track = project.tracks.findIndex(isTrack(at?.track ?? -1));
	const old = project.tracks[track]?.labels?.[at?.label ?? -1];
	if (at && old && text !== undefined && text !== old.text)
		runCommand(setCommand, { track, label: at.label, text });
}

function timeAt(x: number, area: DOMRect): number {
	const { start, end } = project.view;
	return Math.max(0, start + ((x - area.left) / area.width) * (end - start));
}

const dragged = ({ start, end }: Label, edge: "start" | "end", time: number) =>
	start === end ? { start: time, end: time } : { start, end, [edge]: time };

function showDragged(id: number, label: number, times: { start: number; end: number }): void {
	setProject("tracks", isTrack(id), "labels", (labels) =>
		labels?.map((each, index) => (index === label ? { ...each, ...times } : each)),
	);
}

/** Dragging a label's line moves a point label, else the pressed edge; one undo step. */
export function startDragging(
	event: PointerEvent,
	track: Track,
	label: number,
	edge: "start" | "end",
) {
	const area = (event.currentTarget as HTMLElement)
		.closest(".label-track")
		?.getBoundingClientRect();
	const old = track.labels?.[label];
	if (event.button !== 0 || area === undefined || old === undefined) return;
	let moved: { start: number; end: number } | undefined;
	const follow = (move: PointerEvent) => {
		moved = dragged(old, edge, timeAt(move.clientX, area));
		showDragged(track.id, label, moved);
	};
	const drop = () => {
		document.removeEventListener("pointermove", follow);
		const index = project.tracks.findIndex(isTrack(track.id));
		if (moved !== undefined) runCommand(setCommand, { track: index, label, ...moved });
	};
	document.addEventListener("pointermove", follow);
	document.addEventListener("pointerup", drop, { once: true });
}
