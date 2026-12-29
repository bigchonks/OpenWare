import { t } from "../text.ts";
import type { Arguments } from "./command.ts";
import { LAST_LEVEL } from "./edit-headings.ts";

/** The level of headings that an argument holds, or the only word that it takes in place of one. Throws when it holds neither. */
export function levelArgument<Word extends string>(
	{ level }: Arguments,
	word: Word,
): number | Word {
	if (level === word) return word;
	const isLevel = typeof level === "number" && Number.isInteger(level);
	if (isLevel && level >= 1 && level <= LAST_LEVEL) return level;
	throw new Error(t("problem.heading-level", { word }));
}
