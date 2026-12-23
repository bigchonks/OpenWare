import { expect } from "vitest";
import { dialogSettings } from "./session.ts";

// A settings criterion of a dialog whose settings depend on each other or on the selection, where
// expectSettings would type a value the dialog does not allow then.

type Tool = Parameters<typeof dialogSettings>[0];

/**
 * A dialog's settings criterion: the dialog of `command` opens with `opens`, and shows each change
 * of `changes` once it is typed in, each change typed into the dialog as it opens.
 */
export async function expectDialog(
	tool: Tool,
	command: string,
	opens: Readonly<Record<string, unknown>>,
	changes: readonly Readonly<Record<string, unknown>>[],
): Promise<void> {
	const opened = await dialogSettings(tool, command);
	for (const [name, value] of Object.entries(opens)) {
		expect(opened[name], `${command} opens with ${name}`).toEqual(value);
	}
	for (const change of changes) {
		const shown = await dialogSettings(tool, command, change);
		for (const [name, value] of Object.entries(change)) {
			expect(shown[name], `${command} shows ${name} after ${JSON.stringify(change)}`).toEqual(
				value,
			);
		}
	}
}
