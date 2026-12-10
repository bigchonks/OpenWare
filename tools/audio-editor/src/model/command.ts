import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { type Clip, focusIndex, project, type Track } from "./project.ts";

/** A command's arguments as the spec names them: dialog settings, times and the item acted on. */
export type Args = Readonly<Record<string, unknown>>;

/** A menu command: its name, its default shortcut written as on Windows, such as Ctrl+A, and its action. */
export interface Command {
	/** The id the headless session runs it by, such as edit.cut, for a command the spec lists. */
	id?: string;
	name: string;
	/** The name of the command's toolbar button when it differs from `name`, such as Undo for Undo Delete. */
	label?: string | undefined;
	keys?: string;
	/** Whether the command applies now; a command that does not is disabled, not hidden. */
	enabled?: () => boolean;
	/** Whether the switch the command turns on and off is on, which its item marks. */
	checked?: () => boolean;
	/** Whether its item is one choice among the items around it, marked while `checked` says so. */
	radio?: boolean;
	run: (args: Args) => unknown;
}

/** A menu item that opens a submenu of commands, such as File > Import. */
export interface Submenu {
	name: string;
	items: Command[];
}

/** A command the spec lists, by its id, with its name in the menus, its default shortcut, if any, and its action. */
export function command(
	id: string,
	name: string,
	keys: string | undefined,
	run: Command["run"],
): Command {
	return keys === undefined ? { id, name, run } : { id, name, keys, run };
}

/** `commands`, each applying only while `enabled` says so. */
export const enabledWhen = (enabled: () => boolean, commands: Command[]): Command[] =>
	commands.map((each) => ({ ...each, enabled }));

/** A command acting on the track its args name by its index, else on the focused track; with neither it changes nothing. */
export const trackCommand = (
	id: string,
	name: string,
	act: (track: Track, args: Args) => unknown,
) =>
	command(id, name, undefined, (args) => {
		const track = project.tracks[args.track === undefined ? focusIndex() : Number(args.track)];
		return track === undefined ? undefined : act(track, args);
	});
/** A command acting on the clip its args name by track and clip index; with no such clip it does nothing. */
export const clipCommand = (
	id: string,
	name: string,
	act: (track: Track, clip: Clip, args: Args) => unknown,
) =>
	command(id, name, undefined, (args) => {
		const track = project.tracks[Number(args.track)];
		const clip = track?.clips[Number(args.clip)];
		return track && clip ? act(track, clip, args) : undefined;
	});
let session: HeadlessSession | undefined;

/** Connects the session the interface runs every command, open and save through, so each is recorded. */
export function connectSession(next: HeadlessSession): void {
	session = next;
}

/** The session the frame connected. */
export function interfaceSession(): HeadlessSession {
	if (session === undefined) throw new Error("The interface has no session.");
	return session;
}

/** Runs `each` on `track` from one of the track's own controls. */
export const runOnTrack = (each: Command, track: Track, args: Args = {}) =>
	runCommand(each, { track: project.tracks.findIndex(({ id }) => id === track.id), ...args });
/** The item of a track's own menu that runs `each` on it, enabled while `each` applies and `fits` says the track suits it. */
export const trackItem = (track: Track, each: Command, fits = (_: Track) => true): Command => ({
	name: each.name,
	enabled: () => each.enabled?.() !== false && fits(track),
	run: () => runOnTrack(each, track),
});
/** A submenu named after `each` of a menuitemradio per option, a value and its item's name, that runs `each` on `track` with the arg `arg` at that value; the one `current` reads is checked. */
export const trackChoices = (
	track: Track,
	each: Command,
	[arg, current]: [string, () => unknown],
	options: [unknown, string][],
): Submenu => ({
	name: each.name,
	items: options.map(([value, name]) => ({
		...trackItem(track, each),
		...{ name, radio: true, checked: () => current() === value },
		run: () => runOnTrack(each, track, { [arg]: value }),
	})),
});
/** Runs a command from a control: through the session by its id, else directly while it applies. A problem shows in the state. */
export function runCommand(command: Command, args: Args = {}): void {
	if (command.id === undefined) {
		if (command.enabled?.() !== false) command.run(args);
		return;
	}
	interfaceSession()
		.run(command.id, args)
		.catch(() => undefined);
}
