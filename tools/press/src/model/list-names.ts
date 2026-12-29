import { BULLET_LIBRARY } from "./bullet-library.ts";
import { bulletKey, levelFormat, libraryFormat } from "./bullets.ts";
import type { Looks } from "./looks.ts";
import type { ListFormat } from "./new-list.ts";
import { NUMBER_LIBRARY } from "./number-library.ts";
import { bulletLabel, type ListLevel } from "./numbering.ts";
import {
	levelNumberFormat,
	libraryKey,
	libraryNumberFormat,
	numberFormatText,
	numberKey,
} from "./numbers.ts";

/** What a list that is none is called. */
export const NO_LIST = "None";

/** The name that commands take for a level's bullet or number, that of its library where it is in one. */
export function listName(level: ListLevel | undefined): string {
	if (level === undefined) return NO_LIST;
	const bullet = BULLET_LIBRARY.find(({ label }) => label === bulletKey(level));
	const number = NUMBER_LIBRARY.find((each) => libraryKey(each) === numberKey(level));
	const known = bullet?.name ?? number?.name;
	return known ?? bulletLabel(level) ?? numberFormatText(level) ?? level.text;
}

function libraryList(name: string): ListFormat | undefined {
	const bullet = BULLET_LIBRARY.find((each) => each.name === name);
	if (bullet !== undefined) return libraryFormat(bullet);
	const number = NUMBER_LIBRARY.find((each) => each.name === name);
	return number && libraryNumberFormat(number);
}

/** Whether a bullet or number is one of a library, which every document can have. */
export function isLibraryList(name: string): boolean {
	return libraryList(name) !== undefined;
}

/** The bullet or number that a name stands for, one of a library or of the document's lists, or undefined for none. */
export function listNamed({ lists }: Pick<Looks, "lists">, name: string): ListFormat | undefined {
	const known = libraryList(name);
	if (known !== undefined) return known;
	const levels = lists.levels();
	const bullet = levels.find((level) => [bulletKey(level), bulletLabel(level)].includes(name));
	if (bullet !== undefined) return levelFormat(bullet);
	const number = levels.find((level) => [numberKey(level), numberFormatText(level)].includes(name));
	return number && levelNumberFormat(number);
}
