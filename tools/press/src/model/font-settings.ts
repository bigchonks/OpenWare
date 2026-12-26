import type { Arguments } from "./command.ts";
import type { TextLook } from "./text-look.ts";
import {
	type FontStyle,
	fontStyleOf,
	hasSwitch,
	TEXT_SWITCHES,
	type TextSwitch,
	textSettings,
	type UnderlineStyle,
	USUAL_KERNING,
	USUAL_POSITION,
	USUAL_SPACING,
	underlineName,
} from "./text-settings.ts";
import type { Theme } from "./theme.ts";
import type { Typography } from "./typography.ts";

/** What the Font dialog sets of text, by the names its command takes. Lengths are points. */
interface FontSettings extends Readonly<Record<TextSwitch, boolean>>, Typography {
	/** The name of a font, or +Heading or +Body for one of the theme's. */
	readonly font: string;
	readonly style: FontStyle;
	readonly size: number;
	readonly colour: string;
	readonly underline: UnderlineStyle | null;
	readonly underlineColour: string;
	readonly scale: number;
	readonly spacing: "Normal" | "Expanded" | "Condensed";
	/** How far the characters are spaced, or null where they are as usual. */
	readonly spacingBy: number | null;
	readonly position: "Normal" | "Raised" | "Lowered";
	readonly positionBy: number | null;
	readonly kerning: boolean;
	/** The smallest size kerned, or null without kerning. */
	readonly kerningFrom: number | null;
}

/** The settings with null for those that are blank, as where text differs. */
export type ShownFont = { readonly [Name in keyof FontSettings]: FontSettings[Name] | null };

const NORMAL = "Normal";
export const SPACINGS = [NORMAL, "Expanded", "Condensed"] as const;
export const POSITIONS = [NORMAL, "Raised", "Lowered"] as const;

// Reading

/** Which way a number of points goes, and how far, which is null for none. */
function shiftOf<Way extends string>(
	points: number,
	[none, forth, back]: readonly [Way, Way, Way],
) {
	if (points === 0) return { way: none, by: null };
	return { way: points > 0 ? forth : back, by: Math.abs(points) };
}

/** The settings that text with a look has. */
export function fontSettingsOf(look: TextLook): FontSettings {
	const spacing = shiftOf(look.spacing, SPACINGS);
	const position = shiftOf(look.position, POSITIONS);
	const switches = TEXT_SWITCHES.map((name) => [name, hasSwitch(look, name)] as const);
	return {
		font: look.themeFont ?? look.font,
		style: fontStyleOf(look),
		size: look.size,
		colour: look.colour.theme ?? look.colour.hex,
		underline: underlineName(look.underline),
		underlineColour: look.underlineColour?.theme ?? look.underlineColour?.hex ?? "Automatic",
		...(Object.fromEntries(switches) as Record<TextSwitch, boolean>),
		scale: look.scale,
		...{ spacing: spacing.way, spacingBy: spacing.by },
		...{ position: position.way, positionBy: position.by },
		...{ kerning: look.kernedFrom > 0, kerningFrom: look.kernedFrom || null },
		...look.typography,
	};
}

// Typing

/** The settings that exclude each other. */
const EXCLUSIVE: readonly (readonly [TextSwitch, TextSwitch])[] = [
	["strikethrough", "doubleStrikethrough"],
	["superscript", "subscript"],
	["smallCaps", "allCaps"],
];

/** The settings that ticking others clears. */
function clearedBy(typed: Arguments): Arguments {
	const cleared = EXCLUSIVE.flatMap(([one, other]) => {
		if (typed[other] === true) return [[one, false]];
		return typed[one] === true ? [[other, false]] : [];
	});
	return Object.fromEntries(cleared);
}

/** A way that text is shifted and how far, once some of it is typed: a distance alone shifts text that is not. */
function shiftTyped(
	before: ShownFont,
	typed: Arguments,
	name: "spacing" | "position",
	{ forth, usual }: { forth: string; usual: number },
): Arguments {
	const by = `${name}By` as const;
	const isShifted = before[name] !== null && before[name] !== NORMAL;
	const kept = typed[by] === undefined || isShifted ? before[name] : forth;
	const way = typed[name] ?? kept;
	if (way === NORMAL) return { [name]: way, [by]: null };
	const distance = way === before[name] ? before[by] : usual;
	return { [name]: way, [by]: typed[by] ?? distance };
}

function kerningTyped(before: ShownFont, typed: Arguments): Arguments {
	const kerning = typed.kerning ?? (typed.kerningFrom === undefined ? before.kerning : true);
	if (kerning === false) return { kerning, kerningFrom: null };
	const usual = kerning === before.kerning ? before.kerningFrom : USUAL_KERNING;
	return { kerning, kerningFrom: typed.kerningFrom ?? usual };
}

/** The underline once some of it is typed: a colour alone underlines text that is not. */
function underlineTyped(before: ShownFont, typed: Arguments): Arguments {
	const isLined = before.underline !== "(none)" || typed.underlineColour === undefined;
	return { underline: typed.underline ?? (isLined ? before.underline : "Single") };
}

/** What the dialog shows once settings are typed over those before, with what they bring along. Throws for a value that a setting cannot have. */
export function withFontTyped(before: ShownFont, typed: Arguments, theme: Theme): ShownFont {
	// Read for the problems with them alone.
	textSettings(typed, theme);
	const given = Object.entries(typed).filter(([, value]) => value !== undefined);
	return {
		...before,
		...Object.fromEntries(given),
		...clearedBy(typed),
		...underlineTyped(before, typed),
		...shiftTyped(before, typed, "spacing", { forth: "Expanded", usual: USUAL_SPACING }),
		...shiftTyped(before, typed, "position", { forth: "Raised", usual: USUAL_POSITION }),
		...kerningTyped(before, typed),
	};
}

/** The settings that say one thing together, which are written together. */
const TOGETHER = [
	["spacing", "spacingBy"],
	["position", "positionBy"],
	["kerning", "kerningFrom"],
] as const;

/** Typed settings with what each needs beside it, from what the dialog shows with them. */
export function completedFont(typed: Arguments, shown: ShownFont): Arguments {
	const touched = TOGETHER.filter((names) => names.some((name) => typed[name] !== undefined));
	const beside = touched.flat().map((name) => [name, shown[name] ?? undefined] as const);
	return { ...typed, ...Object.fromEntries(beside) };
}

/** The settings that are left out of what is known: a line's colour without the line, and of those written together both where one is blank. */
function unsureOf(shown: ShownFont): readonly string[] {
	const isHalf = ([way, by]: (typeof TOGETHER)[number]) => {
		const isPlain = shown[way] === NORMAL || shown[way] === false;
		return shown[way] === null || (shown[by] === null && !isPlain);
	};
	const colour = shown.underline === null ? ["underlineColour"] : [];
	return [...colour, ...TOGETHER.filter(isHalf).flat()];
}

/** What the dialog shows without what is blank, as the arguments that give text all of it. */
export function knownFont(shown: ShownFont): Arguments {
	const unsure = unsureOf(shown);
	return Object.fromEntries(
		Object.entries(shown).filter(([name, value]) => value !== null && !unsure.includes(name)),
	);
}
