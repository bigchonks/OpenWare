import { parametersText } from "./parameters-text.ts";

/** A step as the Steps list names it: its number from 01, its command's name and its parameters, such as 02 Fade In. */
export function stepLabel(
	index: number,
	name: string,
	args: Readonly<Record<string, unknown>>,
): string {
	const number = String(index + 1).padStart(2, "0");
	const parameters = parametersText(args);
	return parameters === "" ? `${number} ${name}` : `${number} ${name} ${parameters}`;
}
