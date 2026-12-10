import { type Command, command, runCommand, trackCommand } from "../../model/command.ts";
import { preferences } from "../../model/preferences.ts";
import { focusIndex, project, setProject, type Track } from "../../model/project.ts";

/** Gives the focus to the track `by` places from the focused one, the first while none has it; with `select`, selects it and the track it leaves. */
function moveFocus(by: number, select = false): void {
	const from = project.tracks[focusIndex()];
	const count = project.tracks.length;
	const at = from === undefined ? 0 : focusIndex() + by;
	const cycled = preferences.moveTrackFocusCycles ? (at + count) % count : at;
	const to = project.tracks[Math.max(0, Math.min(cycled, count - 1))];
	if (to === undefined) return;
	setProject("focus", to.id);
	if (select)
		setProject("tracks", (track) => track.id === to.id || track.id === from?.id, "selected", true);
}

/** Opens the Track menu of the track with the id `id` in the interface, where its first item takes the focus. */
function openMenu(id: number): void {
	if (typeof document === "undefined") return;
	document.querySelector<HTMLElement>(`[data-track-id="${id}"] [aria-haspopup="menu"]`)?.click();
}

/** Opens a track's Track menu, whose commands `menu` gives, and resolves with the names of its items. */
export const trackMenuCommand = (menu: (track: Track) => Command[]): Command => ({
	...trackCommand("track.menu", "Open Menu", (track) => {
		openMenu(track.id);
		return menu(track).map((item) => item.name);
	}),
	keys: "Shift+M",
});

export const focusCommand = trackCommand("track.focus", "Focus", (track) =>
	setProject("focus", track.id),
);
/** Gives the focus to the first track, or with `last` the last. */
function focusEnd(last: boolean): void {
	const track = last ? project.tracks.at(-1) : project.tracks[0];
	if (track !== undefined) setProject("focus", track.id);
}
const focusMoves = [
	command("focus.previous", "Move Focus to Previous Track", "Up", () => moveFocus(-1)),
	command("focus.next", "Move Focus to Next Track", "Down", () => moveFocus(1)),
	command("focus.previous-select", "Move Focus to Previous and Select", "Shift+Up", () =>
		moveFocus(-1, true),
	),
	command("focus.next-select", "Move Focus to Next and Select", "Shift+Down", () =>
		moveFocus(1, true),
	),
	command("focus.toggle", "Toggle Focused Track", "Enter", () =>
		setProject(
			"tracks",
			(track) => track.id === project.focus,
			"selected",
			(on) => !on,
		),
	),
];
export const commands = [focusCommand, ...focusMoves];
/** Extra > Focus: the moves of the focus with the first and last track. */
export const focusItems: Command[] = [
	...focusMoves.slice(0, 2),
	{ name: "Move Focus to First Track", run: () => focusEnd(false) },
	{ name: "Move Focus to Last Track", run: () => focusEnd(true) },
	...focusMoves.slice(2),
];
const FOCUS_KEYS = new Map(focusMoves.map((each) => [`${each.keys}`, each]));

/** Runs the focus command of Up, Down, Shift with them, or Enter, pressed on the track area or a track; Alt with them is Pitch Up and Pitch Down. */
export function focusOnKey(event: KeyboardEvent): void {
	if (event.altKey || !(event.target as Element).matches("[data-track-id], .track-area")) return;
	const key = event.key.replace("Arrow", "");
	const found = FOCUS_KEYS.get(event.shiftKey ? `Shift+${key}` : key);
	if (found === undefined) return;
	event.preventDefault();
	runCommand(found);
}
