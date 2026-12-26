import type { HeadlessSession } from "@openware/tool-sdk/headless";
import type { Arguments } from "./command.ts";
import type { MenuAction } from "./menu-action.ts";

/** What the interface shows of the session's state for the commands of its menus and toolbars. */
export interface CommandState {
	readonly disabled: readonly string[];
	/** The names of the toggle buttons that read as pressed. */
	readonly pressed: readonly string[];
}

/** Runs a command; the alert shows any problem it meets. */
export async function runCommand(
	session: HeadlessSession,
	command: string,
	args?: Readonly<Record<string, unknown>>,
): Promise<void> {
	await session.run(command, args).catch(() => undefined);
}

/** Runs a command of a dialog, and closes that. On a problem it stays open and shows it. */
export async function acceptDialog(
	session: HeadlessSession,
	command: string,
	args: Arguments,
	close: () => void,
): Promise<void> {
	try {
		await session.run(command, args);
		close();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** Makes actions that run commands, as the session's state has them now. */
export function commandActions(session: HeadlessSession, state: CommandState) {
	const plain = (command: string, label: string, ...shortcuts: readonly string[]): MenuAction => ({
		label,
		shortcuts,
		disabled: state.disabled.includes(command),
		run: () => void runCommand(session, command),
	});
	const toggle = (command: string, label: string, ...shortcuts: readonly string[]) => ({
		...plain(command, label, ...shortcuts),
		checked: state.pressed.includes(label),
	});
	return { plain, toggle };
}
