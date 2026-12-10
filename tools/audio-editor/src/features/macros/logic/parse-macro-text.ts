import { parseParameters } from "./parse-parameters.ts";

/** The steps of a macro file as `macroText` writes it, skipping blank lines; throws at a line that is not a step. */
export function parseMacroText(text: string): { command: string; args: Record<string, unknown> }[] {
	const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
	return lines.map((line, index) => {
		const [, command = "", parameters = ""] = /^\s*([\w.-]+):?(.*)$/.exec(line) ?? [];
		if (command === "") throw new Error(`Line ${index + 1} of the macro file is not a step.`);
		return { command, args: parseParameters(parameters) };
	});
}
