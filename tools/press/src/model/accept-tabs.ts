import type { HeadlessSession } from "@openware/tool-sdk/headless";
import type { Arguments } from "./command.ts";
import { asOneStep } from "./document.ts";

/** A command of a dialog's tabs, with what is typed for it. */
type TypedCommand = readonly [command: string, typed: Arguments];

/** Runs the commands that something is typed for as one step of Undo, and closes their dialog. On a problem nothing is set, and the dialog stays open. */
export async function acceptTabs(
	session: HeadlessSession,
	commands: readonly TypedCommand[],
	close: () => void,
): Promise<void> {
	const changed = commands.filter(([, typed]) => Object.keys(typed).length > 0);
	try {
		await asOneStep(async () => {
			for (const [command, typed] of changed) await session.run(command, typed);
		});
		close();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}
