import { FONT_FAMILIES } from "@openware/typesetting";
import { t } from "../text.ts";
import { optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";

/** The fonts that lists of fonts offer, in alphabetical order. The one for equations is not for text. */
export const FONTS = FONT_FAMILIES.filter((family) => family !== "STIX Two Math").toSorted();

const LONGEST_NAME = 255;

/** The name of a font that the argument font holds, whether or not Openware has it. Throws when it holds none. */
export function fontArgument(args: Arguments): string {
	const name = (optionalText(args, "font") ?? "").trim();
	if (name !== "" && name.length <= LONGEST_NAME && !/\p{Cc}/u.test(name)) return name;
	throw new Error(t("problem.font-name", { most: LONGEST_NAME }));
}
