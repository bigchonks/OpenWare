import { createSignal } from "solid-js";
import { type Command, command, type Submenu } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { isAudio, project, setProject, type Track } from "../../model/project.ts";
import { selectTime } from "../../model/selection.ts";
import { addStatePart } from "../../model/session-parts.ts";
import { transport } from "../../model/transport.ts";
import { shiftTrack } from "../../shared/shift-track.ts";

interface Span {
	start: number;
	end: number;
}

type Alignment =
	| "end-to-end"
	| "together"
	| "start-to-zero"
	| "start-to-cursor"
	| "start-to-selection-end"
	| "end-to-cursor"
	| "end-to-selection-end";

function alignedStarts(spans: readonly Span[], how: Alignment, selection: Span): number[] {
	const lengths = spans.map((span) => span.end - span.start);
	const average = spans.reduce((sum, span) => sum + span.start, 0) / (spans.length || 1);
	let next = spans[0]?.start ?? 0;
	const starts = lengths.map((length) => {
		const start = next;
		next += length;
		return start;
	});
	const place: Record<Alignment, (length: number, i: number) => number> = {
		"end-to-end": (_, i) => starts[i] ?? 0,
		together: () => average,
		"start-to-zero": () => 0,
		"start-to-cursor": () => selection.start,
		"start-to-selection-end": () => selection.end,
		"end-to-cursor": (length) => selection.start - length,
		"end-to-selection-end": (length) => selection.end - length,
	};
	return lengths.map((length, i) => Math.max(0, place[how](length, i)));
}

const [movingSelection, setMovingSelection] = createSignal(false);

const stopped = () => transport.state !== "Playing";

/** Time from where a track's clips or labels start to where they end; undefined if none. */
function spanOf(track: Track): { start: number; end: number } | undefined {
	const items: readonly { start: number; end: number }[] = track.labels ?? track.clips;
	if (items.length === 0) return undefined;
	const start = Math.min(...items.map((item) => item.start));
	return { start, end: Math.max(...items.map((item) => item.end)) };
}

function shifted(track: Track, seconds: number): Partial<Track> {
	if (isAudio(track)) return shiftTrack(track, seconds);
	const move = (time: number) => time + seconds;
	return {
		labels: (track.labels ?? []).map((label) => ({
			...label,
			start: move(label.start),
			end: move(label.end),
		})),
	};
}

const aligned = () =>
	project.tracks.flatMap((track) => {
		const span = track.selected ? spanOf(track) : undefined;
		return span ? [{ track, span }] : [];
	});

/** Moves the selected tracks as `how` says (and the selection, for Move Selection with Tracks) in one step. */
function align(how: Alignment, name: string): void {
	const moved = aligned();
	const starts = alignedStarts(
		moved.map(({ span }) => span),
		how,
		project.selection,
	);
	const shifts = moved.map(({ span }, i) => (starts[i] ?? span.start) - span.start);
	moved.forEach(({ track }, i) => {
		setProject("tracks", (each) => each.id === track.id, shifted(track, shifts[i] ?? 0));
	});
	const by = shifts[0] ?? 0;
	if (movingSelection()) selectTime(project.selection.start + by, project.selection.end + by);
	pushState(
		`Aligned ${how.replaceAll("-", " ")}`,
		name.startsWith("Align") ? name : `Align ${name}`,
	);
}

const ALIGNMENTS: [Alignment, string][] = [
	["end-to-end", "Align End to End"],
	["together", "Align Together"],
	["start-to-zero", "Start to Zero"],
	["start-to-cursor", "Start to Cursor/Selection Start"],
	["start-to-selection-end", "Start to Selection End"],
	["end-to-cursor", "End to Cursor/Selection Start"],
	["end-to-selection-end", "End to Selection End"],
];
const alignCommands: Command[] = ALIGNMENTS.map(([how, name]) => ({
	...command(`tracks.align-${how}`, name, undefined, () => align(how, name)),
	enabled: () => stopped() && aligned().length > 0,
}));
const movingCommand: Command = {
	...command(
		"tracks.move-selection-with-tracks",
		"Move Selection with Tracks",
		undefined,
		({ on }) => setMovingSelection(typeof on === "boolean" ? on : !movingSelection()),
	),
	checked: movingSelection,
};

function sortTracks(compare: (a: Track, b: Track) => number, what: string): void {
	setProject("tracks", (tracks) => [...tracks].sort(compare));
	pushState(`Tracks sorted by ${what}`, `Sort by ${what === "time" ? "Time" : "Name"}`);
}

const startOf = (track: Track) => spanOf(track)?.start ?? Number.POSITIVE_INFINITY;
const sortCommands: Command[] = [
	command("tracks.sort-by-start", "By Start Time", undefined, () =>
		sortTracks((a, b) => startOf(a) - startOf(b), "time"),
	),
	command("tracks.sort-by-name", "By Name", undefined, () =>
		sortTracks((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }), "name"),
	),
].map((each) => ({ ...each, enabled: () => stopped() && project.tracks.length > 1 }));

export const commands = [...alignCommands, movingCommand, ...sortCommands];
addStatePart(() => ({ moveSelectionWithTracks: movingSelection() }));

export const alignMenus: Submenu[] = [
	{ name: "Align Tracks", items: [...alignCommands, movingCommand] },
	{ name: "Sort Tracks", items: sortCommands },
];
