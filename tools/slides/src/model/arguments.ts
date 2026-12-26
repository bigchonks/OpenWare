import { t } from "../text.ts";
import type { Arguments } from "./command.ts";

/** The longest side a slide can have, in points. What a command places may lie as far as that outside of it. */
const LONGEST_SIDE = 4032;
/** The places across and down a slide that commands take, in points. */
export const SLIDE_REACH = { least: -LONGEST_SIDE, most: 2 * LONGEST_SIDE } as const;

/** A dialog's field for a number, with the numbers it takes. */
interface NumberField {
	readonly label: string;
	readonly least: number;
	readonly most: number;
	readonly problem: "problem.range" | "problem.range-points";
}

function numberWhere(
	args: Arguments,
	name: string,
	{ isValid, problem }: { isValid: (value: number) => boolean; problem: Parameters<typeof t>[0] },
): number {
	const value = args[name];
	if (typeof value === "number" && isValid(value)) return value;
	throw new Error(t(problem, { name }));
}

/** The whole number an argument holds. Throws when it holds anything else. */
export function wholeNumber(args: Arguments, name: string): number {
	return numberWhere(args, name, { isValid: Number.isInteger, problem: "problem.whole-number" });
}

/** The whole number from 0 that an argument holds. Throws when it holds anything else. */
export function offsetNumber(args: Arguments, name: string): number {
	const value = wholeNumber(args, name);
	if (value < 0) throw new Error(t("problem.offset", { name }));
	return value;
}

/** The whole number from `least` to `most` that an argument holds. Throws when it holds anything else. */
export function numberFrom(
	args: Arguments,
	name: string,
	{ least, most }: { least: number; most: number },
): number {
	const value = wholeNumber(args, name);
	if (value >= least && value <= most) return value;
	throw new Error(t("problem.range", { name, least, most }));
}

/** The number that an argument holds for a field of a dialog, or undefined when it is left out. Throws when it holds anything else. */
export function optionalNumberFrom(
	args: Arguments,
	name: string,
	{ label, least, most, problem }: NumberField,
): number | undefined {
	const value = args[name];
	if (value === undefined) return undefined;
	if (typeof value === "number" && value >= least && value <= most) return value;
	throw new Error(t(problem, { name: label, least, most }));
}

/** The transparency an argument holds, a share of 100 percent, or 0 when it is left out. Throws when it holds anything else. */
export function transparencyOf({ transparency = 0 }: Arguments): number {
	const isShare = typeof transparency === "number" && transparency >= 0 && transparency <= 100;
	if (isShare) return transparency;
	throw new Error(t("problem.range", { name: "transparency", least: 0, most: 100 }));
}

/** Whether an argument is true, or undefined when it is left out. Throws when it holds anything else. */
export function optionalFlag(args: Arguments, name: string): boolean | undefined {
	const value = args[name];
	if (value === undefined || typeof value === "boolean") return value;
	throw new Error(t("problem.flag", { name }));
}

/** The number an argument holds. Throws when it holds anything else. */
export function finiteNumber(args: Arguments, name: string): number {
	return numberWhere(args, name, { isValid: Number.isFinite, problem: "problem.number" });
}

/** The place across or down the slide that an argument holds, in points. Throws when it holds anything else, or a place too far from any slide. */
export function slideCoordinate(args: Arguments, name: string): number {
	const value = finiteNumber(args, name);
	const { least, most } = SLIDE_REACH;
	if (value >= least && value <= most) return value;
	throw new Error(t("problem.range-points", { name, least, most }));
}

/** The one of `choices` an argument holds. Throws when it holds anything else or is left out. */
export function givenChoice<Choice extends string>(
	args: Arguments,
	name: string,
	choices: readonly Choice[],
): Choice {
	const chosen = choices.find((each) => each === args[name]);
	if (chosen !== undefined) return chosen;
	throw new Error(t("problem.choice", { name, choices: choices.join(", ") }));
}

/** The one of `choices` an argument holds, or `usual` when it is left out. Throws when it holds anything else. */
export function choice<Choice extends string, Usual extends Choice | undefined>(
	args: Arguments,
	name: string,
	{ choices, usual }: { choices: readonly Choice[]; usual: Usual },
): Choice | Usual {
	return args[name] === undefined ? usual : givenChoice(args, name, choices);
}

/** The texts of the list an argument holds. Throws when it holds anything else. */
export function textList(args: Arguments, name: string): readonly string[] {
	const value = args[name];
	if (Array.isArray(value) && value.every((each) => typeof each === "string")) return value;
	throw new Error(t("problem.text-list", { name }));
}

/** The text an argument holds. Throws when it holds anything else or is left out. */
export function givenText(args: Arguments, name: string): string {
	const value = optionalText(args, name);
	if (value === undefined) throw new Error(t("problem.text", { name }));
	return value;
}

/** The text an argument holds, or undefined when it is left out. Throws when it holds anything else. */
export function optionalText(args: Arguments, name: string): string | undefined {
	const value = args[name];
	if (value === undefined || typeof value === "string") return value;
	throw new Error(t("problem.text", { name }));
}
