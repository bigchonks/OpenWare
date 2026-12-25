import { FONT_FAMILIES } from "@openware/typesetting";
import { t } from "../text.ts";
import { optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";

/** The fonts that lists of fonts offer, in alphabetical order. The one for equations is not for text. */
export const FONTS = FONT_FAMILIES.filter((family) => family !== "STIX Two Math").toSorted();

/** The names that stand for the theme's fonts, with what a:latin calls them. */
const THEME_FONTS = { "+Heading": "mj", "+Body": "mn" } as const;

const LONGEST_NAME = 255;

/** A font by its name, or the theme's one that a name such as +Heading stands for. */
export function namedFont(
	name: string,
): { readonly name: string } | { readonly theme: "mj" | "mn" } {
	return name === "+Heading" || name === "+Body" ? { theme: THEME_FONTS[name] } : { name };
}

/** The name of a font that the argument font holds, whether or not Openware has it. Throws when it holds none. */
export function fontArgument(args: Arguments): string {
	const name = (optionalText(args, "font") ?? "").trim();
	if (name !== "" && name.length <= LONGEST_NAME && !/\p{Cc}/u.test(name)) return name;
	throw new Error(t("problem.font-name", { most: LONGEST_NAME }));
}
