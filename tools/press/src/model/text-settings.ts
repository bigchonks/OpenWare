import { t } from "../text.ts";
import { choice, numberWithin, optionalFlag, optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { LEAST_SIZE, MOST_SIZE } from "./font-sizes.ts";
import type { TextFormatting } from "./format-text.ts";
import { type Properties, withoutProperties, withProperty } from "./properties.ts";
import { colourElement } from "./text-colour.ts";
import type { TextLook } from "./text-look.ts";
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

export const FONT_STYLE_NAMES = Object.keys(FONT_STYLES) as readonly FontStyle[];
export const UNDERLINE_NAMES = Object.keys(UNDERLINES) as readonly UnderlineStyle[];

/** The settings that are on or off. */
export const TEXT_SWITCHES = [
	...(["strikethrough", "doubleStrikethrough", "superscript", "subscript"] as const),
	...(["smallCaps", "allCaps", "hidden"] as const),
] as const;

type TextSwitch = (typeof TEXT_SWITCHES)[number];

const MOST_FONT_NAME = 255;
const MOST_SCALE = 600;
/** The most points between characters, and up or down from the line. */
const MOST_DISTANCE = 1584;
/** How far text is spaced or moved where no number says. */
const USUAL_SPACING = 1;
const USUAL_POSITION = 3;
const USUAL_KERNING = 1;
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
	const font = optionalText(args, "font")?.trim();
	if (font === undefined) return undefined;
	if (font === "" || font.length > MOST_FONT_NAME || /\p{Cc}/u.test(font)) {
		throw new Error(t("problem.font"));
	}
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

const readColour: SettingReader = (args, theme) => {
	const colour = optionalText(args, "colour");
	if (colour === undefined) return undefined;
	const property = colourElement(colour, theme);
	if (property === undefined) throw new Error(t("problem.colour", { colour }));
	const isNamed = colour === "Automatic" || property.attributes["w:themeColor"] !== undefined;
	const hex = `#${property.attributes["w:val"]}`;
	return {
		fits: (look) => (isNamed ? look.colour.theme === colour : look.colour.hex === hex),
		write: ({ own }) => withProperty(own, property),
	};
};

const readUnderline: SettingReader = (args) => {
	const name = choice(args, "underline", { choices: UNDERLINE_NAMES, usual: undefined });
	if (name === undefined) return undefined;
	const value = UNDERLINES[name];
	return {
		fits: (look) => look.underline === value,
		write: ({ own }) => {
			const before = findChild(own, "w:u")?.attributes ?? {};
			return withProperty(own, element("w:u", { ...before, "w:val": value }));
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

const READERS: readonly SettingReader[] = [
	readFont,
	readStyle,
	readSize,
	readColour,
	readUnderline,
	...TEXT_SWITCHES.map(readSwitch),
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
];

/** The names of the settings that are read. */
const NAMES: ReadonlySet<string> = new Set([
	...["font", "style", "size", "colour", "underline", ...TEXT_SWITCHES],
	...["scale", "spacing", "spacingBy", "position", "positionBy", "kerning", "kerningFrom"],
]);

/** The settings that arguments of the Font dialog give. Throws for one that is not known, and for a value that a setting cannot have. */
export function textSettings(args: Arguments, theme: Theme): TextSetting[] {
	const unknown = Object.keys(args).find((name) => !NAMES.has(name));
	if (unknown !== undefined) throw new Error(t("problem.no-font-setting", { name: unknown }));
	return READERS.flatMap((read) => read(args, theme) ?? []);
}

/** Text's own properties with settings one after another. */
export function withTextSettings(
	settings: readonly TextSetting[],
	formatting: TextFormatting,
): XmlElement {
	return settings.reduce((own, { write }) => write({ ...formatting, own }), formatting.own);
}
