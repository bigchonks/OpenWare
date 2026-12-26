import { t } from "../text.ts";
import { choice, numberWithin, optionalSettings, optionalText } from "./arguments.ts";
import { readBorder } from "./border.ts";
import {
	AUTOMATIC,
	LINE_STYLES,
	type LineStyle,
	lineStyleOf,
	NO_COLOUR,
	type ShadingSettings,
	shadingElement,
	sideLine,
} from "./box-elements.ts";
import type { BoxChange, BoxLook, BoxSide, SideLine, SideLook } from "./box-sides.ts";
import type { Arguments } from "./command.ts";
import { BOX_SCOPES, type BoxScope } from "./format-box.ts";
import { PATTERN_NAMES, type Pattern, readShading } from "./shading.ts";
import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { element } from "./xml.ts";

export const BOX_SETTINGS = ["None", "Box", "Shadow", "3D", "Custom"] as const;

export type BoxSetting = (typeof BOX_SETTINGS)[number];

/** The widths of a line in points. */
export const LINE_WIDTHS = [0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6] as const;

/** The borders that Custom draws one by one. */
export const CUSTOM_SIDES = [
	...(["top", "bottom", "left", "right"] as const),
	"inside-horizontal",
] as const satisfies readonly BoxSide[];

export type CustomSide = (typeof CUSTOM_SIDES)[number];

/** The sides of a box, each of which has a distance from the text. */
export const TEXT_SIDES = ["top", "bottom", "left", "right"] as const;

/** The space between text and border on each side, in points. */
export type FromText = Readonly<Record<(typeof TEXT_SIDES)[number], number>>;

/** The most points between text and border. */
export const MOST_FROM_TEXT = 31;

/** The space between text and border where nothing says another. */
export const USUAL_FROM_TEXT: FromText = { top: 1, bottom: 1, left: 4, right: 4 };

/** What the Borders and Shading dialog sets, by the names its command takes. */
export interface BoxSettings {
	readonly setting: BoxSetting;
	/** Its line, or null for one that the dialog does not list. */
	readonly style: LineStyle | null;
	readonly colour: string;
	/** Points. */
	readonly width: number;
	readonly sides: readonly CustomSide[];
	readonly fromText: FromText;
	readonly fill: string;
	readonly pattern: Pattern;
	readonly patternColour: string;
}

/** What is given of the settings, and what they are for. */
export type GivenBox = Partial<BoxSettings> & { readonly applyTo?: BoxScope };

/** Settings with null for each that differs among what they are of. */
export type SharedBox = { readonly [Name in keyof BoxSettings]: BoxSettings[Name] | null };

// What there is

function sameLine(one: SideLook, other: SideLook): boolean {
	return JSON.stringify({ ...one, space: 0 }) === JSON.stringify({ ...other, space: 0 });
}

/** The setting that draws the borders there are. */
function settingOf({ sides }: BoxLook): BoxSetting {
	const around = TEXT_SIDES.map((side) => sides.get(side));
	const inside = [sides.get("inside-horizontal"), sides.get("inside-vertical")];
	if (![...around, ...inside].some((line) => line)) return "None";
	const [first] = around;
	const isBox = first && around.every((line) => line && sameLine(line, first));
	if (!isBox || inside.some((line) => line)) return "Custom";
	if (first.hasShadow) return "Shadow";
	return first.isFrame ? "3D" : "Box";
}

/** The settings that draw what there is round and behind something. */
export function boxSettings(look: BoxLook): BoxSettings {
	const { sides, shading } = look;
	const drawn = CUSTOM_SIDES.filter((side) => sides.get(side));
	const line = drawn.map((side) => sides.get(side)).find((each) => each);
	const spaces = TEXT_SIDES.map((side) => [side, sides.get(side)?.space ?? USUAL_FROM_TEXT[side]]);
	const { fill, patternColour } = shading ?? {};
	return {
		setting: settingOf(look),
		style: line ? lineStyleOf(line.style) : "Single solid line",
		colour: line?.colourName ?? AUTOMATIC,
		width: line?.lineWidth ?? 0.5,
		sides: drawn,
		fromText: { ...USUAL_FROM_TEXT, ...Object.fromEntries(spaces) },
		fill: fill?.theme ?? fill?.hex ?? NO_COLOUR,
		pattern: shading?.pattern ?? "Clear",
		patternColour: patternColour?.theme ?? patternColour?.hex ?? AUTOMATIC,
	};
}

// What is given

/** The width that an argument holds, a number or one written as text. */
function givenWidth({ width }: Arguments): number | undefined {
	if (width === undefined) return undefined;
	const wanted = typeof width === "string" && width.trim() !== "" ? Number(width) : width;
	const found = LINE_WIDTHS.find((each) => each === wanted);
	if (found !== undefined) return found;
	throw new Error(t("problem.choice", { name: "width", choices: LINE_WIDTHS.join(", ") }));
}

function givenSides({ sides }: Arguments): CustomSide[] | undefined {
	if (sides === undefined) return undefined;
	const wanted: readonly unknown[] = Array.isArray(sides) ? sides : [null];
	const isKnown = wanted.every((each) => CUSTOM_SIDES.some((side) => side === each));
	if (isKnown) return CUSTOM_SIDES.filter((side) => wanted.includes(side));
	throw new Error(t("problem.border-sides", { choices: CUSTOM_SIDES.join(", ") }));
}

/** The distances an argument gives, those it leaves out being the usual ones. */
function givenFromText(args: Arguments): FromText | undefined {
	const given = optionalSettings(args, "fromText");
	if (given === undefined) return undefined;
	const message = t("problem.number-between", { least: 0, most: MOST_FROM_TEXT });
	const read = (side: keyof FromText) =>
		numberWithin(given[side], [0, MOST_FROM_TEXT], message) ?? USUAL_FROM_TEXT[side];
	return { top: read("top"), bottom: read("bottom"), left: read("left"), right: read("right") };
}

/** The name of a colour that an argument holds. `none` is the name that stands for no colour or for the automatic one there. */
function givenColour(args: Arguments, name: string, none: string, theme: Theme) {
	const colour = optionalText(args, name);
	const isKnown = (value: string) =>
		value === none || (value !== AUTOMATIC && colourElement(value, theme) !== undefined);
	if (colour === undefined || isKnown(colour)) return colour;
	throw new Error(t("problem.colour", { colour }));
}

/** The settings that arguments give, without those they leave out. Throws a problem for one that there is not. */
export function givenBox(args: Arguments, theme: Theme): GivenBox {
	const sides = givenSides(args);
	const read = {
		setting:
			choice(args, "setting", { choices: BOX_SETTINGS, usual: undefined }) ??
			(sides && ("Custom" as const)),
		style: choice(args, "style", { choices: LINE_STYLES, usual: undefined }),
		colour: givenColour(args, "colour", AUTOMATIC, theme),
		width: givenWidth(args),
		sides,
		fromText: givenFromText(args),
		fill: givenColour(args, "fill", NO_COLOUR, theme),
		pattern: choice(args, "pattern", { choices: PATTERN_NAMES, usual: undefined }),
		patternColour: givenColour(args, "patternColour", AUTOMATIC, theme),
		applyTo: choice(args, "applyTo", { choices: BOX_SCOPES, usual: undefined }),
	};
	return Object.fromEntries(Object.entries(read).filter(([, value]) => value !== undefined));
}

// What it changes

const EFFECTS: Readonly<Partial<Record<BoxSetting, "shadow" | "frame">>> = {
	Shadow: "shadow",
	"3D": "frame",
};

const LINE_SETTINGS = ["setting", "style", "colour", "width", "sides", "fromText"] as const;
const FILL_SETTINGS = ["fill", "pattern", "patternColour"] as const;

/** The borders that a setting draws, `sides` being those of Custom. */
export function drawnSides(
	setting: BoxSetting,
	sides: readonly CustomSide[],
): readonly CustomSide[] {
	if (setting === "None") return [];
	return setting === "Custom" ? sides : TEXT_SIDES;
}

function sideLines(settings: SharedBox, theme: Theme): Map<BoxSide, SideLine | null> | undefined {
	const { setting, style, colour, width, sides, fromText } = settings;
	if (setting === null) return undefined;
	const line = sideLine(
		{
			style: style ?? "Single solid line",
			colour: colour ?? AUTOMATIC,
			width: width ?? 0.5,
			effect: EFFECTS[setting],
		},
		theme,
	);
	const spaces = { ...USUAL_FROM_TEXT, "inside-horizontal": 1, ...fromText };
	const drawn = drawnSides(setting, sides ?? []);
	const lines = new Map<BoxSide, SideLine | null>(
		CUSTOM_SIDES.map((side) => [
			side,
			drawn.includes(side) ? { ...line, "w:space": Math.round(spaces[side]) } : null,
		]),
	);
	// The dialog has no box for the lines between the columns of a table, so Custom leaves them as they are.
	return setting === "Custom" ? lines : lines.set("inside-vertical", null);
}

/** The shading of settings, the usual one where they differ. */
function fillOf({ fill, pattern, patternColour }: SharedBox): ShadingSettings {
	return {
		fill: fill ?? NO_COLOUR,
		pattern: pattern ?? "Clear",
		patternColour: patternColour ?? AUTOMATIC,
	};
}

/** What the settings given change, `shown` being all that the dialog shows with them. Borders and shading that nothing is given for stay. */
export function boxChange(given: GivenBox, shown: SharedBox, theme: Theme): BoxChange {
	const has = (names: readonly (keyof GivenBox)[]) => names.some((name) => name in given);
	const sides = has(LINE_SETTINGS) ? sideLines(shown, theme) : undefined;
	return {
		...(sides && { sides }),
		...(has(FILL_SETTINGS) && { shading: shadingElement(fillOf(shown), theme) }),
	};
}

// How it looks

/** The borders and the fill that settings make, to show before they are applied. */
export function boxPreview(settings: SharedBox, theme: Theme) {
	const lines = sideLines(settings, theme);
	const borderOn = (side: BoxSide) => {
		const line = lines?.get(side);
		return line ? readBorder(element("w:top", line), theme) : null;
	};
	const shading = shadingElement(fillOf(settings), theme) ?? undefined;
	return {
		borders: {
			top: borderOn("top"),
			bottom: borderOn("bottom"),
			left: borderOn("left"),
			right: borderOn("right"),
		},
		between: borderOn("inside-horizontal"),
		fill: readShading(shading, theme)?.hex ?? null,
	};
}
