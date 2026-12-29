import type { PressPasteOption } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { choice, optionalFlag, optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { LONGEST_INITIALS } from "./initials.ts";
import { type DeviceOptions, LONGEST_NAME, plainName, USUAL_OPTIONS } from "./options.ts";

const PASTE_OPTIONS: readonly PressPasteOption[] = [
	"Keep Source Formatting",
	"Merge Formatting",
	"Keep Text Only",
];

/** What the options with a list are chosen from, in the order of the lists. */
export const OPTION_CHOICES = {
	unit: ["Inches", "Centimetres", "Millimetres", "Points", "Picas"],
	pasteWithin: PASTE_OPTIONS,
	pasteBetween: PASTE_OPTIONS,
	pasteConflict: [
		...["Keep Source Formatting", "Use Destination Styles"],
		...["Merge Formatting", "Keep Text Only"],
	] as readonly DeviceOptions["pasteConflict"][],
	pasteOther: PASTE_OPTIONS,
	pastePictures: [
		"In line with text",
		"Square",
		"Tight",
		"Behind text",
		"In front of text",
		"Through",
		"Top and bottom",
	],
	fieldShading: ["Never", "Always", "When selected"],
} as const;

/** The options that are on or off. */
const SWITCHES = Object.entries(USUAL_OPTIONS).flatMap(([name, usual]) =>
	typeof usual === "boolean" ? [name] : [],
);

/** The name or the initials that an argument holds, of up to `most` characters. */
function nameIn(args: Arguments, name: string, most: number): string | undefined {
	const typed = optionalText(args, name);
	if (typed === undefined) return undefined;
	const plain = plainName(typed);
	if (plain.length <= most) return plain;
	throw new Error(t("problem.longer-name", { most }));
}

/** The options that arguments give a value. Throws a problem for a value that an option cannot have. */
export function givenOptions(args: Arguments): Partial<DeviceOptions> {
	const texts = {
		userName: nameIn(args, "userName", LONGEST_NAME),
		initials: nameIn(args, "initials", LONGEST_INITIALS),
	};
	const switches = SWITCHES.map((name) => [name, optionalFlag(args, name)]);
	const lists = Object.entries(OPTION_CHOICES).map(([name, choices]) => [
		name,
		choice<string, undefined>(args, name, { choices, usual: undefined }),
	]);
	const given = [...Object.entries(texts), ...switches, ...lists];
	return Object.fromEntries(given.filter(([, value]) => value !== undefined));
}
