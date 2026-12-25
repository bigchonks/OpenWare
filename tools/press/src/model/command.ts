/** The arguments of a command, by the names the spec gives them. */
export type Arguments = Readonly<Record<string, unknown>>;

/** A command the spec lists, as a feature implements it for the headless session. */
export interface Command {
	/** Runs the command and returns its result, if it has one. Throws an Error whose message the alert shows for a problem. */
	run(args: Arguments): unknown;
	/** Whether the command's control is disabled now, or running it with `args` is; a disabled command changes nothing. */
	disabled?(args?: Arguments): boolean;
	/** The name of the command's toggle button while that reads as pressed. */
	pressed?(): string | undefined;
	/** The values the command's dialog shows as it opens, then after `typed` is typed into it. */
	dialog?(typed: Arguments): Arguments;
}

/** A feature's commands by id. Each feature's state.ts exports its own as `commands`. */
export type Commands = Readonly<Record<string, Command>>;

/** What a command asks before it goes on, such as whether to save changes. The interface asks it in a dialog, so it is no problem that an alert shows. */
export class Question extends Error {}

/** What a command that takes long throws once the user cancels it, which is no problem that an alert shows. */
export class Cancelled extends Error {}
