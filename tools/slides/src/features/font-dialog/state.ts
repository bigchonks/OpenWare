import { createSignal } from "solid-js";
import { choice, givenChoice, optionalFlag, optionalNumberFrom } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { fontArgument, namedFont } from "../../model/fonts.ts";
import { formatsNow, formatText, hasFormattedText } from "../../model/format-text.ts";
import { hexColour, namedColour, nameOfColour } from "../../model/named-colour.ts";
import { noteRecentColour } from "../../model/recent-colours.ts";
import { withFont, withTextColour, withUnderlineColour } from "../../model/run-properties.ts";
import type { TextFormat } from "../../model/text.ts";
import { withAttribute, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";
import { type FontStyle, fontSettings, type SpacingKind } from "./logic/font-settings.ts";

/** What a:rPr's u calls the underlines of the Font dialog, in the order it lists them. */
const UNDERLINES = {
	"(none)": "none",
	"Single line": "sng",
	"Double line": "dbl",
	"Heavy line": "heavy",
	"Dotted line": "dotted",
	"Dotted heavy line": "dottedHeavy",
	"Dash line": "dash",
	"Dash heavy line": "dashHeavy",
	"Dash long line": "dashLong",
	"Dash long heavy line": "dashLongHeavy",
	"Dot dash line": "dotDash",
	"Dot dash heavy line": "dotDashHeavy",
	"Dot dot dash line": "dotDotDash",
	"Dot dot dash heavy line": "dotDotDashHeavy",
	"Wavy line": "wavy",
	"Wavy heavy line": "wavyHeavy",
	"Wavy double line": "wavyDbl",
} as const;

export type Underline = keyof typeof UNDERLINES;

/** The dialog's choices, in the order it lists them. */
export const UNDERLINE_NAMES = Object.keys(UNDERLINES) as Underline[];
export const FONT_STYLES: readonly FontStyle[] = ["Regular", "Italic", "Bold", "Bold Italic"];
export const SPACING_KINDS: readonly SpacingKind[] = ["Normal", "Expanded", "Condensed"];

/** The numbers that the dialog's fields take. */
export const SIZE_RANGE = { least: 1, most: 4000 } as const;
export const OFFSET_RANGE = { least: -100, most: 100 } as const;
export const BY_RANGE = { least: 0, most: 1584 } as const;

/** The name that commands take for the text's own colour. */
export const AUTOMATIC = "Automatic";

/** The spaces between characters that Format > Character Spacing offers, in its order. */
export const CHARACTER_SPACINGS = [
	{ name: "very-tight", points: -3 },
	{ name: "tight", points: -1.5 },
	{ name: "normal", points: 0 },
	{ name: "loose", points: 3 },
	{ name: "very-loose", points: 6 },
] as const;

/** What the Font dialog shows of text. */
interface Settings extends ReturnType<typeof fontSettings> {
	readonly font: string;
	readonly colour: string;
	/** Empty for an underline that the dialog does not list, such as one of words alone. */
	readonly underline: Underline | "";
	readonly underlineColour: string;
}

/** Settings a person gave, those left out undefined. */
export type TypedSettings = {
	readonly [Name in keyof Settings]?: Exclude<Settings[Name], ""> | undefined;
};

/** The dialog's settings with those that differ in the text blank: empty for a name, and null for a number or a checkbox. */
export type ShownSettings = {
	readonly [Name in keyof Settings]: Settings[Name] extends string
		? Settings[Name] | ""
		: Settings[Name] | null;
};

/** A command on text, and so disabled while there is none to act on. */
function onText(run: Command["run"]): Command {
	return { run, disabled: () => !hasFormattedText() };
}

/** The colour that an argument names, or undefined when it is left out. Throws when it names none. */
function colourArgument(args: Arguments, name: "colour" | "underlineColour"): string | undefined {
	const value = args[name];
	if (value === undefined || value === AUTOMATIC) return value;
	if (typeof value === "string" && namedColour(value) !== undefined) return value;
	throw new Error(t("problem.colour", { name: String(value) }));
}

/** The dialog's settings that a command's arguments hold. Throws when one is outside its range. */
function typedSettings(args: Arguments): TypedSettings {
	const points = { ...SIZE_RANGE, problem: "problem.range-points" } as const;
	return {
		font: args.font === undefined ? undefined : fontArgument(args),
		style: choice(args, "style", { choices: FONT_STYLES, usual: undefined }),
		size: optionalNumberFrom(args, "size", { ...points, label: t("font-dialog.size") }),
		colour: colourArgument(args, "colour"),
		underline: choice(args, "underline", { choices: UNDERLINE_NAMES, usual: undefined }),
		underlineColour: colourArgument(args, "underlineColour"),
		strikethrough: optionalFlag(args, "strikethrough"),
		doubleStrikethrough: optionalFlag(args, "doubleStrikethrough"),
		superscript: optionalFlag(args, "superscript"),
		subscript: optionalFlag(args, "subscript"),
		offset: optionalNumberFrom(args, "offset", {
			...OFFSET_RANGE,
			label: t("font-dialog.offset"),
			problem: "problem.range",
		}),
		smallCaps: optionalFlag(args, "smallCaps"),
		allCaps: optionalFlag(args, "allCaps"),
		equaliseHeight: optionalFlag(args, "equaliseHeight"),
		spacing: choice(args, "spacing", { choices: SPACING_KINDS, usual: undefined }),
		by: optionalNumberFrom(args, "by", {
			...BY_RANGE,
			label: t("font-dialog.by"),
			problem: "problem.range-points",
		}),
		kerning: optionalFlag(args, "kerning"),
		kerningFrom: optionalNumberFrom(args, "kerningFrom", {
			...points,
			label: t("font-dialog.kerning-from"),
		}),
	};
}

/** The settings of text of a format once `typed` is typed into the dialog. */
function settingsOf(format: TextFormat, typed: TypedSettings): Settings {
	const { font, colour, underline, underlineColour } = format;
	const ownUnderline = underlineColour === null ? AUTOMATIC : nameOfColour(underlineColour);
	return {
		...fontSettings(format, typed),
		font: typed.font ?? font,
		colour: typed.colour ?? nameOfColour(colour),
		underline:
			typed.underline ?? UNDERLINE_NAMES.find((name) => UNDERLINES[name] === underline) ?? "",
		underlineColour: typed.underlineColour ?? ownUnderline,
	};
}

/** What the Font dialog shows once `typed` is typed into it. */
export function shownSettings(typed: TypedSettings = {}): ShownSettings {
	const each = formatsNow().map((format) => settingsOf(format, typed));
	const name = <Value extends string>(read: (settings: Settings) => Value) =>
		commonValue(each.map(read)) ?? "";
	const value = <Value>(read: (settings: Settings) => Value) => commonValue(each.map(read)) ?? null;
	return {
		font: name(({ font }) => font),
		style: name(({ style }) => style),
		size: value(({ size }) => size),
		colour: name(({ colour }) => colour),
		underline: name(({ underline }) => underline),
		underlineColour: name(({ underlineColour }) => underlineColour),
		strikethrough: value(({ strikethrough }) => strikethrough),
		doubleStrikethrough: value(({ doubleStrikethrough }) => doubleStrikethrough),
		superscript: value(({ superscript }) => superscript),
		subscript: value(({ subscript }) => subscript),
		offset: value(({ offset }) => offset),
		smallCaps: value(({ smallCaps }) => smallCaps),
		allCaps: value(({ allCaps }) => allCaps),
		equaliseHeight: value(({ equaliseHeight }) => equaliseHeight),
		spacing: name(({ spacing }) => spacing),
		by: value(({ by }) => by),
		kerning: value(({ kerning }) => kerning),
		kerningFrom: value(({ kerningFrom }) => kerningFrom),
	};
}

/** An attribute of a:rPr: the settings that change it, and what it is for them. */
interface Written {
	readonly attribute: string;
	readonly from: readonly (keyof Settings)[];
	write(settings: Settings): string;
}

function flag(isOn: boolean): string {
	return isOn ? "1" : "0";
}

/** A number as files hold it: a whole one of the parts that a point or percent has. */
function parts(value: number, perUnit: number): string {
	return String(Math.round(value * perUnit));
}

function strikeOf({ strikethrough, doubleStrikethrough }: Settings): string {
	if (doubleStrikethrough) return "dblStrike";
	return strikethrough ? "sngStrike" : "noStrike";
}

function capsOf({ smallCaps, allCaps }: Settings): string {
	if (allCaps) return "all";
	return smallCaps ? "small" : "none";
}

const WRITTEN: readonly Written[] = [
	{ attribute: "b", from: ["style"], write: ({ style }) => flag(style.startsWith("Bold")) },
	{ attribute: "i", from: ["style"], write: ({ style }) => flag(style.endsWith("Italic")) },
	{ attribute: "sz", from: ["size"], write: ({ size }) => parts(size, 100) },
	{
		attribute: "u",
		from: ["underline"],
		write: ({ underline }) => UNDERLINES[underline || "(none)"],
	},
	{ attribute: "strike", from: ["strikethrough", "doubleStrikethrough"], write: strikeOf },
	{
		attribute: "baseline",
		from: ["superscript", "subscript", "offset"],
		write: ({ offset }) => parts(offset, 1000),
	},
	{ attribute: "cap", from: ["smallCaps", "allCaps"], write: capsOf },
	{
		attribute: "normalizeH",
		from: ["equaliseHeight"],
		write: ({ equaliseHeight }) => flag(equaliseHeight),
	},
	{
		attribute: "spc",
		from: ["spacing", "by"],
		write: ({ spacing, by }) => parts(spacing === "Condensed" ? -by : by, 100),
	},
	{
		attribute: "kern",
		from: ["kerning", "kerningFrom"],
		write: ({ kerning, kerningFrom }) => (kerning ? parts(kerningFrom, 100) : "0"),
	},
];

/** The element of a colour that a command took, or null for the text's own. */
function colourElement(name: string): XmlElement | null {
	return namedColour(name) ?? null;
}

/** Run properties with the font and colours that `typed` gives; the rest stay. */
function withNames(properties: XmlElement, typed: TypedSettings): XmlElement {
	const { font, colour, underlineColour } = typed;
	const inFont = font === undefined ? properties : withFont(properties, namedFont(font));
	const inColour = colour === undefined ? inFont : withTextColour(inFont, colourElement(colour));
	return underlineColour === undefined
		? inColour
		: withUnderlineColour(inColour, colourElement(underlineColour));
}

/** Run properties of text of a format with the settings that `typed` gives; the rest stay. */
function withSettings(
	properties: XmlElement,
	format: TextFormat,
	typed: TypedSettings,
): XmlElement {
	const settings = settingsOf(format, typed);
	return WRITTEN.filter(({ from }) => from.some((name) => typed[name] !== undefined)).reduce(
		(current, { attribute, write }) => withAttribute(current, attribute, write(settings)),
		withNames(properties, typed),
	);
}

function applyTyped(typed: TypedSettings): void {
	if (Object.values(typed).every((value) => value === undefined)) return;
	formatText((properties, format) => withSettings(properties, format, typed));
}

function applySettings(args: Arguments): void {
	const typed = typedSettings(args);
	applyTyped(typed);
	for (const name of [typed.colour, typed.underlineColour]) {
		const hex = hexColour(name ?? "");
		if (hex !== undefined) noteRecentColour(hex);
	}
}

/** Switches Superscript or Subscript as its command's `on` says, or else on unless all the text has it already. */
function offsetCommand(name: "superscript" | "subscript"): Command {
	return onText((args) => {
		const isOn = optionalFlag(args, "on") ?? shownSettings()[name] !== true;
		applyTyped({ [name]: isOn });
	});
}

function setCharacterSpacing(args: Arguments): void {
	const names = CHARACTER_SPACINGS.map(({ name }) => name);
	const chosen = givenChoice(args, "spacing", names);
	const points = CHARACTER_SPACINGS.find(({ name }) => name === chosen)?.points ?? 0;
	formatText((properties) => withAttribute(properties, "spc", parts(points, 100)));
}

/** The points between the characters of the text, or undefined where they differ. */
export function spacingShown(): number | undefined {
	return commonValue(formatsNow().map(({ spacing }) => spacing));
}

/** The names of this feature's toggles that the text has on. */
export function pressedOffsets(): string[] {
	const { superscript, subscript } = shownSettings();
	return [
		...(superscript ? [t("font.superscript")] : []),
		...(subscript ? [t("font.subscript")] : []),
	];
}

export type FontTab = "font" | "spacing";

/** The Font dialog, and the tab that it opens on. */
export const fontDialog = commandDialog();
const [firstTab, setFirstTab] = createSignal<FontTab>("font");

export { firstTab };

export function openFontDialog(tab: FontTab): void {
	setFirstTab(tab);
	fontDialog.open();
}

export const commands: Commands = {
	"format.font": {
		...onText(applySettings),
		dialog: (typed) => ({ ...shownSettings(typedSettings(typed)) }),
	},
	"text.superscript": offsetCommand("superscript"),
	"text.subscript": offsetCommand("subscript"),
	"text.character-spacing": onText(setCharacterSpacing),
};
