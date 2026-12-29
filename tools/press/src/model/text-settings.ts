import type { PressColour } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { choice, numberWithin, optionalFlag, optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { fontName } from "./font-name.ts";
import { LEAST_SIZE, MOST_SIZE } from "./font-sizes.ts";
import { type Properties, withoutProperties, withProperty } from "./properties.ts";
import { colourElement } from "./text-colour.ts";
import type { TextFormatting } from "./text-formatting.ts";
import { MOST_SCALE, type TextLook } from "./text-look.ts";
import {
	switchElement,
	withBold,
	withFont,
	withItalic,
	withRaised,
	withSize,
	withStrike,
} from "./text-properties.ts";
import type { Theme } from "./theme.ts";
import {
	LIGATURE_NAMES,
	MOST_SETS,
	NO_SET,
	NUMBER_FORM_NAMES,
	NUMBER_SPACING_NAMES,
	readTypography,
	type Typography,
	typographyElements,
} from "./typography.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** One setting of the Font dialog, as text is searched for it and as text gets it. */
export interface TextSetting {
	/** Whether text that looks so, with the properties in force on it, has the setting. */
	fits(look: TextLook, shown: Properties): boolean;
	/** The text's own properties with the setting. */
	write(formatting: TextFormatting): XmlElement;
}

/** The font styles, by the names that the Font dialog gives them. */
const FONT_STYLES = {
	Regular: { bold: false, italic: false },
	Italic: { bold: false, italic: true },
	Bold: { bold: true, italic: false },
	"Bold Italic": { bold: true, italic: true },
} as const;

/** What w:u writes for each underline style, by the names that the Font dialog gives them. */
const UNDERLINES = {
	"(none)": "none",
	"Words only": "words",
	Single: "single",
	Double: "double",
	Thick: "thick",
	Dotted: "dotted",
	"Dotted heavy": "dottedHeavy",
	Dash: "dash",
	"Dashed heavy": "dashedHeavy",
	"Dashed long": "dashLong",
	"Dashed long heavy": "dashLongHeavy",
	"Dot dash": "dotDash",
	"Dot dash heavy": "dashDotHeavy",
	"Dot dot dash": "dotDotDash",
	"Dot dot dash heavy": "dashDotDotHeavy",
	Wave: "wave",
	"Wave heavy": "wavyHeavy",
	"Wave double": "wavyDouble",
} as const;

export type FontStyle = keyof typeof FONT_STYLES;
export type UnderlineStyle = keyof typeof UNDERLINES;

/** The font style of text that is bold and italic, or not. */
export function fontStyleOf({ bold, italic }: Pick<TextLook, "bold" | "italic">): FontStyle {
	if (bold) return italic ? "Bold Italic" : "Bold";
	return italic ? "Italic" : "Regular";
}

/** The name of the underline that w:u writes, or null for one that the dialog does not list. */
export function underlineName(value: string): UnderlineStyle | null {
	return UNDERLINE_NAMES.find((name) => UNDERLINES[name] === value) ?? null;
}

export const FONT_STYLE_NAMES = Object.keys(FONT_STYLES) as readonly FontStyle[];
export const UNDERLINE_NAMES = Object.keys(UNDERLINES) as readonly UnderlineStyle[];

/** The settings that are on or off. */
export const TEXT_SWITCHES = [
	...(["strikethrough", "doubleStrikethrough", "superscript", "subscript"] as const),
	...(["smallCaps", "allCaps", "hidden"] as const),
] as const;

export type TextSwitch = (typeof TEXT_SWITCHES)[number];

/** The most points between characters, and up or down from the line. */
export const MOST_DISTANCE = 1584;
/** How far text is spaced or moved, and from which size it is kerned, where no number says. */
export const USUAL_SPACING = 1;
export const USUAL_POSITION = 3;
export const USUAL_KERNING = 1;
const TWIPS = 20;
const HALVES = 2;

/** Reads one setting from the arguments of the Font dialog, or undefined where they leave it out. */
type SettingReader = (args: Arguments, theme: Theme) => TextSetting | undefined;

// Settings that are on or off

/** Two lines through the text in place of a single one, or none. */
function withDoubleStrike({ own, styled }: TextFormatting, on: boolean): XmlElement {
	const plain = withoutProperties(own, "w:strike", "w:dstrike");
	const single = styled.strike === "single" ? [switchElement("w:strike", false)] : [];
	if ((styled.strike === "double") === on) return plain;
	return [...single, switchElement("w:dstrike", on)].reduce(withProperty, plain);
}

const CAPITALS = { small: "w:smallCaps", all: "w:caps" } as const;

/** Small letters shown as small or full capitals in place of the other kind, or as they are. */
function withCapitals(
	{ own, styled }: TextFormatting,
	kind: keyof typeof CAPITALS,
	on: boolean,
): XmlElement {
	const plain = withoutProperties(own, ...Object.values(CAPITALS));
	const wanted = on ? kind : "none";
	if (styled.capitals === wanted) return plain;
	const other = styled.capitals === "none" || styled.capitals === kind ? [] : [styled.capitals];
	const off = other.map((each) => switchElement(CAPITALS[each], false));
	return [...off, switchElement(CAPITALS[kind], on)].reduce(withProperty, plain);
}

interface SwitchSetting {
	isOn(look: TextLook): boolean;
	write(formatting: TextFormatting, on: boolean): XmlElement;
}

const SWITCHES: Readonly<Record<TextSwitch, SwitchSetting>> = {
	strikethrough: { isOn: ({ strike }) => strike === "single", write: withStrike },
	doubleStrikethrough: { isOn: ({ strike }) => strike === "double", write: withDoubleStrike },
	superscript: {
		isOn: ({ raised }) => raised === "superscript",
		write: (formatting, on) => withRaised(formatting, on ? "superscript" : "none"),
	},
	subscript: {
		isOn: ({ raised }) => raised === "subscript",
		write: (formatting, on) => withRaised(formatting, on ? "subscript" : "none"),
	},
	smallCaps: {
		isOn: ({ capitals }) => capitals === "small",
		write: (formatting, on) => withCapitals(formatting, "small", on),
	},
	allCaps: {
		isOn: ({ capitals }) => capitals === "all",
		write: (formatting, on) => withCapitals(formatting, "all", on),
	},
	hidden: {
		isOn: ({ hidden }) => hidden,
		write: ({ own }, on) => withProperty(own, switchElement("w:vanish", on)),
	},
};

/** Whether text that looks so has a setting that is on or off. */
export function hasSwitch(look: TextLook, name: TextSwitch): boolean {
	return SWITCHES[name].isOn(look);
}

function readSwitch(name: TextSwitch): SettingReader {
	const { isOn, write } = SWITCHES[name];
	return (args) => {
		const on = optionalFlag(args, name);
		if (on === undefined) return undefined;
		return {
			fits: (look) => isOn(look) === on,
			write: (formatting) => {
				// Taking away what text has not leaves what it has in its place, such as a double line for a single one.
				const isLeft = !(on || isOn(formatting.look));
				return isLeft ? formatting.own : write(formatting, on);
			},
		};
	};
}

// Settings with a value

const readFont: SettingReader = (args, { fonts }) => {
	const font = fontName(args);
	if (font === undefined) return undefined;
	const themed = new Map([
		["+Heading", fonts.heading],
		["+Body", fonts.body],
	]);
	const wanted = (themed.get(font) ?? font).toLowerCase();
	return {
		fits: (look) => look.font.toLowerCase() === wanted,
		write: (formatting) => withFont(formatting, font),
	};
};

const readStyle: SettingReader = (args) => {
	const name = choice(args, "style", { choices: FONT_STYLE_NAMES, usual: undefined });
	if (name === undefined) return undefined;
	const { bold, italic } = FONT_STYLES[name];
	return {
		fits: (look) => look.bold === bold && look.italic === italic,
		write: (formatting) => withItalic({ ...formatting, own: withBold(formatting, bold) }, italic),
	};
};

/** The number an argument holds, or undefined when it is left out. Throws a problem when it is out of range. */
function numberIn(args: Arguments, name: string, least: number, most: number) {
	return numberWithin(args[name], [least, most], t("problem.number-between", { least, most }));
}

const readSize: SettingReader = (args) => {
	const size = numberIn(args, "size", LEAST_SIZE, MOST_SIZE);
	if (size === undefined) return undefined;
	const rounded = Math.round(size * HALVES) / HALVES;
	return {
		fits: (look) => look.size === rounded,
		write: (formatting) => withSize(formatting, rounded),
	};
};

/** A colour that an argument names. */
interface GivenColour {
	/** The w:color that stands for it. */
	readonly property: XmlElement;
	/** Whether text or a line has it, one of its own by how it looks. */
	isOf(colour: PressColour): boolean;
}

function colourIn(args: Arguments, name: string, theme: Theme): GivenColour | undefined {
	const colour = optionalText(args, name);
	if (colour === undefined) return undefined;
	const property = colourElement(colour, theme);
	if (property === undefined) throw new Error(t("problem.colour", { colour }));
	const isNamed = colour === "Automatic" || property.attributes["w:themeColor"] !== undefined;
	const hex = `#${property.attributes["w:val"]}`;
	return { property, isOf: (each) => (isNamed ? each.theme === colour : each.hex === hex) };
}

const readColour: SettingReader = (args, theme) => {
	const colour = colourIn(args, "colour", theme);
	if (colour === undefined) return undefined;
	return {
		fits: (look) => colour.isOf(look.colour),
		write: ({ own }) => withProperty(own, colour.property),
	};
};

/** The colour of an underline that has none of its own. */
const TEXT_COLOUR: PressColour = { hex: "#000000", theme: "Automatic" };

/** The attributes that give a w:u the colour of a w:color. */
function underlineColour({ property: { attributes } }: GivenColour) {
	const { "w:val": value, ...themed } = attributes;
	return { "w:color": value, ...themed };
}

/** The style and the colour of an underline, each of which stays where it is left out. A colour alone underlines text that is not. */
const readUnderline: SettingReader = (args, theme) => {
	const name = choice(args, "underline", { choices: UNDERLINE_NAMES, usual: undefined });
	const colour = colourIn(args, "underlineColour", theme);
	if (name === undefined && colour === undefined) return undefined;
	const value = name && UNDERLINES[name];
	return {
		fits: (look) =>
			(value === undefined || look.underline === value) &&
			(colour === undefined || colour.isOf(look.underlineColour ?? TEXT_COLOUR)),
		write: ({ own, look }) => {
			const now = look.underline === UNDERLINES["(none)"] ? UNDERLINES.Single : look.underline;
			const { "w:val": _, ...before } = findChild(own, "w:u")?.attributes ?? {};
			const colours = colour === undefined ? before : underlineColour(colour);
			return withProperty(own, element("w:u", { "w:val": value ?? now, ...colours }));
		},
	};
};

// Settings that one property holds as a number

/** A property that is a number, the same as `usual` where text has none. Without `isExact` any number on the same side of 0 has the setting. */
function numberSetting(
	name: string,
	{ value, usual, isExact }: { value: number; usual: number; isExact: boolean },
): TextSetting {
	return {
		fits: (_, shown) => {
			const has = numberAttribute(shown.get(name), "w:val", usual);
			return isExact ? has === value : Math.sign(has) === Math.sign(value);
		},
		write: ({ own }) => withProperty(own, element(name, { "w:val": value })),
	};
}

const readScale: SettingReader = (args) => {
	const scale = numberIn(args, "scale", 1, MOST_SCALE);
	if (scale === undefined) return undefined;
	return numberSetting("w:w", { value: Math.round(scale), usual: 100, isExact: true });
};

/** A setting that goes one way or the other by a number of points, which are `unit` of what is written each. */
function readShift({
	name,
	ways: [forth, back],
	property,
	unit,
	usualBy,
}: {
	name: "spacing" | "position";
	ways: readonly [string, string];
	property: string;
	unit: number;
	usualBy: number;
}): SettingReader {
	return (args) => {
		const by = numberIn(args, `${name}By`, 0, MOST_DISTANCE);
		const way = choice(args, name, { choices: ["Normal", forth, back], usual: undefined });
		if (way === undefined && by === undefined) return undefined;
		const distance = Math.round((by ?? usualBy) * unit);
		const signed = way === back ? -distance : distance;
		const value = way === "Normal" ? 0 : signed;
		return numberSetting(property, { value, usual: 0, isExact: by !== undefined });
	};
}

const readKerning: SettingReader = (args) => {
	const from = numberIn(args, "kerningFrom", LEAST_SIZE, MOST_SIZE);
	const on = optionalFlag(args, "kerning") ?? (from === undefined ? undefined : true);
	if (on === undefined) return undefined;
	const value = on ? Math.round((from ?? USUAL_KERNING) * HALVES) : 0;
	return numberSetting("w:kern", { value, usual: 0, isExact: from !== undefined });
};

// OpenType features

/** The stylistic set that an argument names or numbers. */
function setIn(args: Arguments): Typography["stylisticSet"] | undefined {
	const set = args.stylisticSet;
	if (set === undefined || set === NO_SET) return set;
	const isKnown = typeof set === "number" && Number.isInteger(set) && set >= 1 && set <= MOST_SETS;
	if (!isKnown) throw new Error(t("problem.stylistic-set", { most: MOST_SETS }));
	return set;
}

const readFeatures: SettingReader = (args) => {
	const spacings = { choices: NUMBER_SPACING_NAMES, usual: undefined };
	const given = {
		ligatures: choice(args, "ligatures", { choices: LIGATURE_NAMES, usual: undefined }),
		numberSpacing: choice(args, "numberSpacing", spacings),
		numberForms: choice(args, "numberForms", { choices: NUMBER_FORM_NAMES, usual: undefined }),
		stylisticSet: setIn(args),
		contextualAlternates: optionalFlag(args, "contextualAlternates"),
	};
	const names = FEATURE_SETTINGS.filter((name) => given[name] !== undefined);
	if (names.length === 0) return undefined;
	return {
		fits: (_, shown) => {
			const has = readTypography(shown);
			return names.every((name) => has[name] === given[name]);
		},
		write: ({ own }) => typographyElements(given).reduce(withProperty, own),
	};
};

const READERS: readonly SettingReader[] = [
	readFont,
	readStyle,
	readSize,
	readColour,
	readUnderline,
	readScale,
	readShift({
		name: "spacing",
		ways: ["Expanded", "Condensed"],
		property: "w:spacing",
		unit: TWIPS,
		usualBy: USUAL_SPACING,
	}),
	readShift({
		name: "position",
		ways: ["Raised", "Lowered"],
		property: "w:position",
		unit: HALVES,
		usualBy: USUAL_POSITION,
	}),
	readKerning,
	readFeatures,
];

/** The names of the settings that turn on OpenType features. */
const FEATURE_SETTINGS = [
	...(["ligatures", "numberSpacing", "numberForms"] as const),
	...(["stylisticSet", "contextualAlternates"] as const),
] as const;

/** The names of the settings that are read. */
const NAMES: ReadonlySet<string> = new Set([
	...["font", "style", "size", "colour", "underline", "underlineColour", ...TEXT_SWITCHES],
	...["scale", "spacing", "spacingBy", "position", "positionBy", "kerning", "kerningFrom"],
	...FEATURE_SETTINGS,
]);

/** The settings that arguments of the Font dialog give. Throws for one that is not known, and for a value that a setting cannot have. */
export function textSettings(args: Arguments, theme: Theme): TextSetting[] {
	const unknown = Object.keys(args).find((name) => !NAMES.has(name));
	if (unknown !== undefined) throw new Error(t("problem.no-font-setting", { name: unknown }));
	// What is taken away goes first, as it would take what comes in its place with it, such as a subscript for a superscript.
	const isTurnedOn = (name: TextSwitch) => args[name] === true;
	const switches = [
		...TEXT_SWITCHES.filter((name) => !isTurnedOn(name)),
		...TEXT_SWITCHES.filter(isTurnedOn),
	];
	return [...READERS, ...switches.map(readSwitch)].flatMap((read) => read(args, theme) ?? []);
}

/** Text's own properties with settings one after another. */
export function withTextSettings(
	settings: readonly TextSetting[],
	formatting: TextFormatting,
): XmlElement {
	return settings.reduce((own, { write }) => write({ ...formatting, own }), formatting.own);
}
