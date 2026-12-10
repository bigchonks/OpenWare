import { parametersText } from "./parameters-text.ts";

/** A macro's steps as its exported file holds them: a line per step, its command's id, a colon and its parameters. */
export function macroText(
	steps: readonly { command: string; args: Readonly<Record<string, unknown>> }[],
): string {
	const lines = steps.map(({ command, args }) => `${command}: ${parametersText(args)}`.trimEnd());
	return `${lines.join("\n")}\n`;
}
