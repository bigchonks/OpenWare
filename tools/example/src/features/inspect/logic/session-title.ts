import type { Inspection } from "./build-report.ts";

/** The longest title Openware's sessions sidebar takes. */
const TITLE_LENGTH = 120;

/** The session's name in Openware's sessions sidebar: the newest inspected file's name, cut to fit, or undefined with nothing inspected. */
export function sessionTitle(history: readonly Inspection[]): string | undefined {
	const title = history[0]?.name.trim().slice(0, TITLE_LENGTH).trimEnd();
	return title ? title : undefined;
}
