import { t } from "../text.ts";
import type { Arguments } from "./command.ts";

/** The whole number an argument holds. Throws when it holds anything else. */
export function wholeNumber(args: Arguments, name: string): number {
	const value = args[name];
	if (typeof value === "number" && Number.isInteger(value)) return value;
	throw new Error(t("problem.whole-number", { name }));
}

/** The number of points an argument holds, from `least` to `most`. Throws when it holds anything else. */
export function pointsBetween(
	args: Arguments,
	name: string,
	{ least, most }: { least: number; most: number },
): number {
	const value = args[name];
	if (typeof value === "number" && value >= least && value <= most) return value;
	throw new Error(t("problem.points-between", { name, least, most }));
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

/** The one of `choices` an argument holds. Throws when it holds anything else or is left out. */
export function requiredChoice<Choice extends string>(
	args: Arguments,
	name: string,
	choices: readonly Choice[],
): Choice {
	const chosen = choice(args, name, { choices, usual: undefined });
	if (chosen !== undefined) return chosen;
	throw new Error(t("problem.choice", { name, choices: choices.join(", ") }));
}

/** Whether an argument is true, or undefined when it is left out. Throws when it holds anything else. */
export function optionalFlag(args: Arguments, name: string): boolean | undefined {
	const value = args[name];
	if (value === undefined || typeof value === "boolean") return value;
	throw new Error(t("problem.true-false", { name }));
}

/** Whether an argument is true; left out it is not. Throws when it holds anything but true or false. */
export function flag(args: Arguments, name: string): boolean {
	return optionalFlag(args, name) ?? false;
}

/** The text an argument holds, or undefined when it is left out. Throws when it holds anything else. */
export function optionalText(args: Arguments, name: string): string | undefined {
	const value = args[name];
	if (value === undefined || typeof value === "string") return value;
	throw new Error(t("problem.text", { name }));
}

/** The text an argument holds. Throws when it holds anything else or is left out. */
export function requiredText(args: Arguments, name: string): string {
	const value = optionalText(args, name);
	if (value !== undefined) return value;
	throw new Error(t("problem.text", { name }));
}

/** The settings that an argument holds as an object, or undefined when it is left out. Throws when it holds anything else. */
export function optionalSettings(args: Arguments, name: string): Arguments | undefined {
	const value = args[name];
	if (value === undefined) return undefined;
	if (typeof value === "object" && value !== null && !Array.isArray(value)) return { ...value };
	throw new Error(t("problem.settings", { name }));
}

/** The number an argument holds, or undefined when it is left out. Throws the problem `message` when it holds anything else or is out of range. */
export function numberWithin(
	value: unknown,
	[least, most]: readonly [number, number],
	message: string,
): number | undefined {
	if (value === undefined) return undefined;
	if (typeof value === "number" && value >= least && value <= most) return value;
	throw new Error(message);
}
