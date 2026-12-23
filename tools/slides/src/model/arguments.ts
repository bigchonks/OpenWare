import { t } from "../text.ts";
import type { Arguments } from "./command.ts";

/** The whole number an argument holds. Throws when it holds anything else. */
export function wholeNumber(args: Arguments, name: string): number {
	const value = args[name];
	if (typeof value === "number" && Number.isInteger(value)) return value;
	throw new Error(t("problem.whole-number", { name }));
}

/** The one of `choices` an argument holds, or `usual` when it is left out. Throws when it holds anything else. */
export function choice<Choice extends string, Usual extends Choice | undefined>(
	args: Arguments,
	name: string,
	{ choices, usual }: { choices: readonly Choice[]; usual: Usual },
): Choice | Usual {
	const value = args[name];
	if (value === undefined) return usual;
	const chosen = choices.find((each) => each === value);
	if (chosen !== undefined) return chosen;
	throw new Error(t("problem.choice", { name, choices: choices.join(", ") }));
}

/** The text an argument holds, or undefined when it is left out. Throws when it holds anything else. */
export function optionalText(args: Arguments, name: string): string | undefined {
	const value = args[name];
	if (value === undefined || typeof value === "string") return value;
	throw new Error(t("problem.text", { name }));
}
