import type { PressColour, PressTextFormat } from "@openware/tool-sdk/headless";
import { adjustHsl, brightnessOf, hexOf, rgbOf } from "./colour-maths.ts";
import { isOn, type Properties } from "./properties.ts";
import { SCHEME_COLOURS, type Theme } from "./theme.ts";
import { pointsFromTwips } from "./units.ts";
import { numberAttribute, type XmlElement } from "./xml.ts";

/** The formatting the state tells of text, which does not name its proofing language yet. */
export type TextFormat = Omit<PressTextFormat, "language">;

/** How text looks: what the state tells of it, and what else drawing it takes. */
export interface TextLook extends TextFormat {
	readonly hidden: boolean;
	/** Capital letters in place of small ones, at their size or, for small caps, smaller. */
	readonly capitals: "none" | "all" | "small";
	readonly raised: "none" | "superscript" | "subscript";
	/** Points added between characters. */
	readonly spacing: number;
	/** The colour behind it, or null. */
	readonly background: string | null;
	/** The tag of the language its spelling is checked in, or null for text that is not checked. */
	readonly proofing: string | null;
}

/** The language of text that names none. */
export const USUAL_LANGUAGE = "en-GB";

/** The scheme colour and the picker's name of each name a w:themeColor gives. */
const THEME_COLOURS: Readonly<Record<string, readonly [keyof typeof SCHEME_COLOURS, string]>> = {
	text1: ["dk1", "Text 1"],
	dark1: ["dk1", "Text 1"],
	background1: ["lt1", "Background 1"],
	light1: ["lt1", "Background 1"],
	text2: ["dk2", "Text 2"],
	dark2: ["dk2", "Text 2"],
	background2: ["lt2", "Background 2"],
	light2: ["lt2", "Background 2"],
	accent1: ["accent1", "Accent 1"],
	accent2: ["accent2", "Accent 2"],
	accent3: ["accent3", "Accent 3"],
	accent4: ["accent4", "Accent 4"],
	accent5: ["accent5", "Accent 5"],
	accent6: ["accent6", "Accent 6"],
	hyperlink: ["hlink", "Hyperlink"],
	followedHyperlink: ["folHlink", "Followed Hyperlink"],
};

/** The colours of highlights, by what w:highlight writes. */
export const HIGHLIGHTS: Readonly<Record<string, string>> = {
	black: "#000000",
	blue: "#0000FF",
	cyan: "#00FFFF",
	green: "#00FF00",
	magenta: "#FF00FF",
	red: "#FF0000",
	yellow: "#FFFF00",
	white: "#FFFFFF",
	darkBlue: "#000080",
	darkCyan: "#008080",
	darkGreen: "#008000",
	darkMagenta: "#800080",
	darkRed: "#800000",
	darkYellow: "#808000",
	darkGray: "#808080",
	lightGray: "#C0C0C0",
};

/** The font of text that names none, as the format's specification has it. */
const USUAL_FONT = "Times New Roman";

const AUTOMATIC: PressColour = { hex: "#000000", theme: "Automatic" };
const AUTOMATIC_ON_DARK: PressColour = { hex: "#FFFFFF", theme: "Automatic" };
/** The brightness below which white text reads better on a colour than black. */
const DARK = 0.179;

/** The part of a theme colour that a tint or shade written as two hex digits keeps, from 0 to 1. */
export function partKept(value: string | undefined): number {
	return /^[0-9a-f]{2}$/i.test(value ?? "") ? Number.parseInt(value ?? "", 16) / 255 : 1;
}

/** The theme colour named, lighter by a tint or darker by a shade. */
export function themeColour(
	name: string,
	kept: { tint: number; shade: number },
	theme: Theme,
): PressColour | undefined {
	const known = THEME_COLOURS[name];
	if (known === undefined) return undefined;
	const [scheme, title] = known;
	const base = theme.colours[SCHEME_COLOURS[scheme]];
	const lighter = Math.round((1 - kept.tint) * 100);
	const darker = Math.round((1 - kept.shade) * 100);
	const change =
		lighter > 0 ? { factor: kept.tint, offset: 1 - kept.tint } : { factor: kept.shade };
	const plain = lighter <= 0 && darker <= 0;
	const variation = lighter > 0 ? `, Lighter ${lighter}%` : `, Darker ${darker}%`;
	return {
		hex: plain ? base : hexOf(adjustHsl(rgbOf(base), 2, change)),
		theme: plain ? title : title + variation,
	};
}

/** The name a w:themeColor gives a colour that the picker names `title`. */
export function themeColourId(title: string): string | undefined {
	return Object.keys(THEME_COLOURS).find((id) => THEME_COLOURS[id]?.[1] === title);
}

/** The colour that attributes such as w:color's give, or undefined for the automatic one. */
export function readColour(
	holder: XmlElement | undefined,
	names: { value: string; theme: string },
	theme: Theme,
): PressColour | undefined {
	const attributes = holder?.attributes ?? {};
	const named = attributes[`w:${names.theme}`];
	const prefix = names.theme === "themeColor" ? "theme" : names.theme;
	const kept = {
		tint: partKept(attributes[`w:${prefix}Tint`]),
		shade: partKept(attributes[`w:${prefix}Shade`]),
	};
	const themed = named === undefined ? undefined : themeColour(named, kept, theme);
	if (themed !== undefined) return themed;
	const value = attributes[`w:${names.value}`] ?? "auto";
	if (!/^[0-9a-f]{6}$/i.test(value)) return undefined;
	return { hex: `#${value.toUpperCase()}`, theme: null };
}

function fontOf(fonts: XmlElement | undefined, theme: Theme): string {
	const themed = fonts?.attributes["w:asciiTheme"];
	if (themed === undefined) return fonts?.attributes["w:ascii"] ?? USUAL_FONT;
	return themed.startsWith("major") ? theme.fonts.heading : theme.fonts.body;
}

function strikeOf(properties: Properties): TextLook["strike"] {
	if (isOn(properties.get("w:dstrike"))) return "double";
	return isOn(properties.get("w:strike")) ? "single" : "none";
}

function capitalsOf(properties: Properties): TextLook["capitals"] {
	if (isOn(properties.get("w:caps"))) return "all";
	return isOn(properties.get("w:smallCaps")) ? "small" : "none";
}

function raisedOf(properties: Properties): TextLook["raised"] {
	const value = properties.get("w:vertAlign")?.attributes["w:val"];
	return value === "superscript" || value === "subscript" ? value : "none";
}

function backgroundOf(properties: Properties, theme: Theme): string | null {
	const highlight = HIGHLIGHTS[properties.get("w:highlight")?.attributes["w:val"] ?? ""];
	const shading = readColour(properties.get("w:shd"), { value: "fill", theme: "themeFill" }, theme);
	return highlight ?? shading?.hex ?? null;
}

/** The colour of text that has none of its own: black, or white on a dark colour. */
function automaticOn(background: string | null): PressColour {
	const isDark = background !== null && brightnessOf(rgbOf(background)) < DARK;
	return isDark ? AUTOMATIC_ON_DARK : AUTOMATIC;
}

/** The language that text is checked in. Hidden text is not checked, as nobody sees its errors. */
function proofingOf(properties: Properties): string | null {
	if (isOn(properties.get("w:noProof")) || isOn(properties.get("w:vanish"))) return null;
	return properties.get("w:lang")?.attributes["w:val"] ?? USUAL_LANGUAGE;
}

/** How text with the character properties in force looks. */
export function readTextLook(properties: Properties, theme: Theme): TextLook {
	const colour = { value: "val", theme: "themeColor" };
	const background = backgroundOf(properties, theme);
	const size = numberAttribute(properties.get("w:sz"), "w:val", 20) / 2;
	return {
		font: fontOf(properties.get("w:rFonts"), theme),
		size: Math.min(1638, Math.max(1, size)),
		bold: isOn(properties.get("w:b")),
		italic: isOn(properties.get("w:i")),
		underline: properties.get("w:u")?.attributes["w:val"] ?? "none",
		strike: strikeOf(properties),
		colour: readColour(properties.get("w:color"), colour, theme) ?? automaticOn(background),
		hidden: isOn(properties.get("w:vanish")),
		capitals: capitalsOf(properties),
		raised: raisedOf(properties),
		spacing: pointsFromTwips(numberAttribute(properties.get("w:spacing"), "w:val", 0)),
		background,
		proofing: proofingOf(properties),
	};
}

/** What the state tells of a look. */
export function textFormat(look: TextLook): TextFormat {
	const { font, size, bold, italic, underline, strike, colour } = look;
	return { font, size, bold, italic, underline, strike, colour };
}
