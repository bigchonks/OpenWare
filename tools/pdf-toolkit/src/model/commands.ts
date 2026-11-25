/** A command the spec lists, as a feature implements it for the headless session. */
export interface Command {
	/** Runs the command with the spec's arguments by name, and returns its result if it has one. */
	run(args: Readonly<Record<string, unknown>>): unknown;
	/** Whether the command's control is enabled now; always enabled when left out. */
	enabled?: () => boolean;
}

/** A feature's commands by id. Each feature's state.ts exports its own as `commands`. */
export type Commands = Readonly<Record<string, Command>>;
