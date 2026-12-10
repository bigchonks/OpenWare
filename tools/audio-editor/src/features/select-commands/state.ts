import { createSignal } from "solid-js";
import { type Command, command, type Submenu } from "../../model/command.ts";
import { type Clip, project } from "../../model/project.ts";
import {
	clipBoundaries,
	selectedOrAllTracks,
	selectTime,
	selectTracks,
} from "../../model/selection.ts";
import { selectSyncLockedCommand } from "../../model/sync-lock.ts";
import { transport } from "../../model/transport.ts";
import { zeroCrossingNear } from "./logic/zero-crossing-near.ts";

/** How far At Zero Crossings looks on each side of an edge, as a share of a second. */
const ZERO_CROSSING_REACH = 1 / 200;

const [storedSelection, setStoredSelection] = createSignal<{ start: number; end: number }>();
const [storedCursor, setStoredCursor] = createSignal<number>();

const playing = () => transport.state !== "Stopped";
const start = () => project.selection.start;
const end = () => project.selection.end;

/** Selects from `from` to `to` when both are known. */
function selectIf(from: number | undefined, to: number | undefined): void {
	if (from !== undefined && to !== undefined) selectTime(from, to);
}

/** Selects the time of `clip`, when there is one. */
const selectClip = (clip: Clip | undefined) => selectIf(clip?.start, clip?.end);

/** The clips of the selected tracks, or of every track while none is, in time order. */
const clips = () =>
	selectedOrAllTracks()
		.flatMap((track) => track.clips)
		.sort((a, b) => a.start - b.start);

const inAllTracks = () => selectTracks(project.tracks.map((track) => track.id));

/**
 * Moves the selection's edges to the nearest zero crossings of the first selected track, so that
 * its first and last samples are the quietest beside a crossing; a cursor stays a cursor.
 */
function atZeroCrossings(): void {
	const track = project.tracks.find((each) => each.selected);
	if (track === undefined) return;
	const rate = track.sampleRate;
	const near = (index: number) =>
		zeroCrossingNear(track.channels, index, Math.round(rate * ZERO_CROSSING_REACH));
	const first = near(Math.round(start() * rate)) / rate;
	const after = end() > start() ? (near(Math.round(end() * rate) - 1) + 1) / rate : first;
	selectTime(first, after);
}

const tracksMenu: Submenu = {
	name: "Tracks",
	items: [
		command("select.all-tracks", "In All Tracks", "Ctrl+Shift+K", inAllTracks),
		selectSyncLockedCommand,
	],
};

const regionMenu: Submenu = {
	name: "Region",
	items: [
		{
			id: "select.left-at-playback",
			name: "Left at Playback Position",
			keys: "[",
			enabled: playing,
			run: () => selectTime(transport.position, end()),
		},
		{
			id: "select.right-at-playback",
			name: "Right at Playback Position",
			keys: "]",
			enabled: playing,
			run: () => selectTime(start(), transport.position),
		},
		{
			id: "select.track-start-to-cursor",
			name: "Track Start to Cursor",
			keys: "Shift+J",
			run: () => selectIf(clipBoundaries()[0], end()),
		},
		{
			id: "select.cursor-to-track-end",
			name: "Cursor to Track End",
			keys: "Shift+K",
			run: () => selectIf(start(), clipBoundaries().at(-1)),
		},
		{
			id: "select.track-start-to-end",
			name: "Track Start to End",
			run: () => selectIf(clipBoundaries()[0], clipBoundaries().at(-1)),
		},
		command("select.store", "Store Selection", undefined, () =>
			setStoredSelection({ ...project.selection }),
		),
		{
			id: "select.retrieve",
			name: "Retrieve Selection",
			enabled: () => storedSelection() !== undefined,
			run: () => selectIf(storedSelection()?.start, storedSelection()?.end),
		},
	],
};

const clipsMenu: Submenu = {
	name: "Audio Clips",
	items: [
		{
			id: "select.previous-boundary-to-cursor",
			name: "Previous Clip Boundary to Cursor",
			run: () =>
				selectIf(
					clipBoundaries().findLast((time) => time < start()),
					end(),
				),
		},
		{
			id: "select.cursor-to-next-boundary",
			name: "Cursor to Next Clip Boundary",
			run: () =>
				selectIf(
					start(),
					clipBoundaries().find((time) => time > end()),
				),
		},
		{
			id: "select.previous-clip",
			name: "Previous Clip",
			keys: "Alt+,",
			run: () => selectClip(clips().findLast((clip) => clip.start < start())),
		},
		{
			id: "select.next-clip",
			name: "Next Clip",
			keys: "Alt+.",
			run: () => selectClip(clips().find((clip) => clip.start > start())),
		},
	],
};

/** The Select menu's commands after All and None: by track, region and clip, the stored cursor and zero crossings. */
export const selectMenuCommands: (Command | Submenu)[] = [
	tracksMenu,
	regionMenu,
	clipsMenu,
	{
		id: "cursor.to-stored",
		name: "Cursor to Stored Cursor Position",
		enabled: () => storedCursor() !== undefined,
		run: () => selectIf(storedCursor(), storedCursor()),
	},
	command("select.store-cursor", "Store Cursor Position", undefined, () =>
		setStoredCursor(start()),
	),
	{
		id: "select.zero-crossings",
		name: "At Zero Crossings",
		keys: "Z",
		enabled: () => project.tracks.some((track) => track.selected),
		run: atZeroCrossings,
	},
];

/** The commands of the Select menu and its submenus, for the shortcut keys. */
export const selectShortcuts: Command[] = selectMenuCommands.flatMap((entry) =>
	"items" in entry ? entry.items : [entry],
);
