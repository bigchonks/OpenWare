import { createSignal } from "solid-js";
import { type Args, type Command, runCommand } from "../../model/command.ts";
import { followDrag, isFinger } from "../../model/pointer-drag.ts";
import { project, type Track } from "../../model/project.ts";
import { selectAll, selectNone, selectTime, selectTracks } from "../../model/selection.ts";
import { addStatePart } from "../../model/session-parts.ts";
import { snapped } from "../../model/snap.ts";
import { movedEdges } from "./logic/moved-edges.ts";
import { selectionMode } from "./logic/selection-mode.ts";
import { timeAt } from "./logic/time-at.ts";
import { tracksBetween } from "./logic/tracks-between.ts";

export type SelectionModeId = "start-end" | "start-length" | "length-end" | "length-center";

/** The track clicked last without Shift, from which Shift and a click selects. */
let anchorTrack: number | undefined;
/** What the Selection toolbar's two fields show. */
const [selectionModeId, setSelectionModeId] = createSignal<SelectionModeId>("start-end");
/** Whether each tap on a track's name adds it to the selected tracks or takes it out, as a finger holds no Ctrl. */
const [selectsSeveral, setSelectsSeveral] = createSignal(false);

const trackIds = () => project.tracks.map((track) => track.id);
const time = (value: unknown) => (typeof value === "number" ? value : undefined);

/** Selects time, and the tracks at the indices given, as dragging across them or typing into the Selection toolbar does. */
function selectEdges({ start, end, tracks }: Args): void {
	const moved = movedEdges(project.selection, time(start), time(end));
	selectTime(moved.start, moved.end);
	if (Array.isArray(tracks)) selectTracks(tracks.map((index) => project.tracks[index]?.id ?? -1));
}

/** The selection's end farther from `time`, which stays put when Shift and a click extends it. */
function farEnd(time: number): number {
	const { start, end } = project.selection;
	return Math.abs(time - start) > Math.abs(time - end) ? start : end;
}

/** Selects a track alone, adds or removes it with toggle, or selects from the last one clicked with range. */
function selectTrack({ track, mode }: Args): void {
	const id = project.tracks[Number(track)]?.id;
	if (id === undefined) return;
	if (mode === "range" && anchorTrack !== undefined) {
		selectTracks(tracksBetween(trackIds(), anchorTrack, id));
		return;
	}
	anchorTrack = id;
	const chosen = project.tracks.filter((other) =>
		mode === "toggle" ? other.selected !== (other.id === id) : other.id === id,
	);
	selectTracks(chosen.map((other) => other.id));
}

const trackSelect: Command = { id: "track.select", name: "Select Track", run: selectTrack };
const modeCommand: Command = {
	id: "view.selection-mode",
	name: "Selection mode",
	run: ({ mode }: Args) => setSelectionModeId(mode as SelectionModeId),
};

/** The Select menu's commands. */
export const selectCommands: Command[] = [
	{ id: "select.all", name: "All", keys: "Ctrl+A", run: selectAll },
	{ id: "select.none", name: "None", run: selectNone },
];

export const commands: Command[] = [
	...selectCommands,
	{ id: "select.time", name: "Select Time", run: selectEdges },
	{
		id: "select.extend",
		name: "Extend Selection",
		run: ({ to }: Args) => selectTime(farEnd(Number(to)), Number(to)),
	},
	trackSelect,
	modeCommand,
];

function trackIdAt(x: number, y: number): number | undefined {
	const group = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-track-id]");
	return group?.dataset.trackId === undefined ? undefined : Number(group.dataset.trackId);
}

/**
 * Selects by pressing a track's waveform and dragging: the time from where it was pressed, or with
 * Shift from the selection's far end, on the tracks from that one to the one under the pointer. A
 * finger selects once it moves sideways, and a tap puts the cursor where it is.
 */
export function startSelecting(event: PointerEvent, track: Track): void {
	if (event.button !== 0) return;
	const area = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const timeOf = (x: number) => Math.max(0, timeAt(x, area, project.view));
	const fixedTime = event.shiftKey ? farEnd(timeOf(event.clientX)) : timeOf(event.clientX);
	const fixedTrack = event.shiftKey ? (anchorTrack ?? track.id) : track.id;
	let current = track.id;
	const follow = (move: PointerEvent) => {
		anchorTrack = fixedTrack;
		current = trackIdAt(move.clientX, move.clientY) ?? current;
		selectTracks(tracksBetween(trackIds(), fixedTrack, current));
		selectTime(snapped(fixedTime), snapped(timeOf(move.clientX)));
	};
	if (!isFinger(event)) follow(event);
	followDrag(event, { during: follow, drop: follow, sideways: true });
}

/** How a click on a track's name selects: as Shift or Ctrl says, or as Ctrl while Select Several is on. */
function clickMode(event: MouseEvent): "range" | "toggle" | "single" {
	if (event.shiftKey) return "range";
	return event.ctrlKey || event.metaKey || selectsSeveral() ? "toggle" : "single";
}

/** A click on a track's name selects it alone, Ctrl or Select Several adds or removes it, and Shift selects from the last clicked. */
export function clickTrackName(event: MouseEvent, track: Track): void {
	runCommand(trackSelect, {
		track: project.tracks.findIndex((other) => other.id === track.id),
		mode: clickMode(event),
	});
}

/** Sets the Selection toolbar's mode, which renames its two fields after what they show. */
export const chooseSelectionMode = (mode: SelectionModeId) => runCommand(modeCommand, { mode });

/** Sets the selection from a time typed into the Selection toolbar's field at `index`. */
export function typeSelectionField(index: 0 | 1, seconds: number): void {
	const mode = selectionMode(selectionModeId());
	const values = mode.read(project.selection);
	values[index] = seconds;
	const { start, end } = mode.solve(values, index);
	selectTime(start, end);
}

export { selectionModeId, selectsSeveral, setSelectsSeveral };

addStatePart(() => ({ selectionMode: selectionModeId() }), "view");
