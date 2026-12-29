import { t } from "../text.ts";

/** A text that a document can hold as a name. */
const NAME = /^[^\p{Cc}\p{Cs}\uFFFE\uFFFF]{1,255}$/u;

/** The most characters that a name typed for something of the user's own has. */
const LONGEST_NAME = 100;

export function isName(value: unknown): value is string {
	return typeof value === "string" && NAME.test(value);
}

/** The name that something of the user's own gets from what was typed. Throws a problem for none and for too long a one. */
export function givenName(typed: string): string {
	const name = typed.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]+/gu, " ").trim();
	if (name === "") throw new Error(t("problem.scheme-unnamed"));
	if (name.length > LONGEST_NAME) {
		throw new Error(t("problem.scheme-long", { most: LONGEST_NAME }));
	}
	return name;
}

/** The name that a dialog offers for something new: Custom and the first number that is free. */
export function freeName(taken: ReadonlyMap<string, unknown>): string {
	let number = 1;
	while (taken.has(t("theme-schemes.custom-name", { number }))) number += 1;
	return t("theme-schemes.custom-name", { number });
}

/** What was kept under names of the user's own, as a list of names with their values: those that make sense. */
export function namedEntries<Value>(
	kept: unknown,
	isValue: (value: unknown) => value is Value,
): ReadonlyMap<string, Value> {
	const entries: readonly unknown[] = Array.isArray(kept) ? kept : [];
	return new Map(
		entries.filter(
			(entry): entry is [string, Value] =>
				Array.isArray(entry) && isName(entry[0]) && isValue(entry[1]),
		),
	);
}
