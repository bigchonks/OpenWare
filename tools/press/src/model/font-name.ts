import { t } from "../text.ts";
import { optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";

const LONGEST_NAME = 255;

/** The font that arguments name, or undefined when it is left out. Throws when no file can hold the name. */
export function fontName(args: Arguments): string | undefined {
	const font = optionalText(args, "font")?.trim();
	if (font === undefined) return undefined;
	const isWritten = font !== "" && font.length <= LONGEST_NAME;
	if (isWritten && !/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u.test(font)) return font;
	throw new Error(t("problem.font"));
}
