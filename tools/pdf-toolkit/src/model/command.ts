import { type PageItem, pages, selection } from "./document.ts";

/** A command the spec lists, as a feature implements it for the headless session. */
export interface Command {
	/** Runs the command with the spec's arguments by name, and returns its result if it has one. */
	run(args: Readonly<Record<string, unknown>>): unknown;
	/** Whether the command's control is disabled now; a disabled command changes nothing. */
	disabled?(): boolean;
}

/** A feature's commands by id. Each feature's state.ts exports its own as `commands`. */
export type Commands = Readonly<Record<string, Command>>;

/** A page action: it works on the selected pages and is disabled while no page is selected. */
export function pageAction(run: () => unknown): Command {
	return { run, disabled: () => selection().size === 0 };
}

/** The page at a command's `position` argument, counting from 1. Throws when there is none. */
export function pageAt(position: unknown): PageItem {
	const page = pages()[Number(position) - 1];
	if (page === undefined) throw new Error(`There is no page at position ${String(position)}.`);
	return page;
}
