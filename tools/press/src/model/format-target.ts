import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { Arguments } from "./command.ts";
import { acceptDialog } from "./command-actions.ts";
import { setProblem } from "./document.ts";
import type { ShownFormat } from "./style-format.ts";

/** The formatting that a dialog of its own sets, by the names that a style's settings have for it. */
export type FormatPart = "font" | "paragraph" | "tabs" | "borders";

/** What the dialogs for formatting set in place of what is selected: a style that is made or changed in a dialog of its own. */
export interface FormatTarget {
	/** The formatting that it has now. */
	shown(): ShownFormat;
	/** Whether it is a style of text alone. */
	isOfText(): boolean;
	/** Whether its outline level is not its own to set. */
	isHeading(): boolean;
	/** Gives it what is typed into a dialog. Throws a problem for what it cannot have. */
	give(part: FormatPart, typed: Arguments): void;
}

/** What the dialogs for formatting set, or null for what is selected. */
const [formatTarget, setFormatTarget] = createSignal<FormatTarget | null>(null);

export { formatTarget, setFormatTarget };

/** A dialog for formatting: the command it runs for what is selected, what it sets of a style, and what is typed. */
interface FormatDialog {
	readonly command: string;
	readonly part: FormatPart;
	readonly typed: Arguments;
	close(): void;
}

/** Sets what is typed into a dialog for formatting on the style that it is for, or on what is selected. */
export async function acceptFormat(
	session: HeadlessSession,
	{ command, part, typed, close }: FormatDialog,
): Promise<void> {
	const target = formatTarget();
	if (target === null) await acceptDialog(session, command, typed, close);
	else giveTarget(target, part, typed, close);
}

/** Gives a style what is typed into a dialog, and closes that. On a problem the dialog stays open and shows it. */
export function giveTarget(
	target: FormatTarget,
	part: FormatPart,
	typed: Arguments,
	close: () => void,
): void {
	try {
		setProblem(null);
		target.give(part, typed);
		close();
	} catch (error) {
		if (error instanceof Error) setProblem(error.message);
	}
}
