import type { PressColour, PressTextFormat } from "@openware/tool-sdk/headless";
import { type Border, readBorder } from "./border.ts";
import { brightnessOf, rgbOf } from "./colour-maths.ts";
import { isOn, type Properties } from "./properties.ts";
import { readShading, type Shading } from "./shading.ts";
import type { Theme } from "./theme.ts";
import { featuresOf, kernedFrom, readTypography, type Typography } from "./typography.ts";
import { pointsFromTwips } from "./units.ts";
import { readColour } from "./written-colour.ts";
import { numberAttribute, type XmlElement } from "./xml.ts";

/** The formatting the state tells of text, which does not name its proofing language yet. */
export type TextFormat = Omit<PressTextFormat, "language">;

/** How text looks: what the state tells of it, and what else drawing it takes. */
export interface TextLook extends TextFormat {
	/** The name of the theme's font that it follows, as text.font takes it, or null for a font of its own. */
	readonly themeFont: "+Heading" | "+Body" | null;
	/** The colour of its underline, or null for that of the text. */
	readonly underlineColour: PressColour | null;
	readonly hidden: boolean;
	/** Capital letters in place of small ones, at their size or, for small caps, smaller. */
	readonly capitals: "none" | "all" | "small";
	readonly raised: "none" | "superscript" | "subscript";
	/** Points added between characters. */
	readonly spacing: number;
	/** The width of its characters, in per cent of the font's. */
	readonly scale: number;
	/** How far it is raised above the line, in points. */
	readonly position: number;
	/** The size in points from which it is kerned, or 0 where it is not. */
	readonly kernedFrom: number;
	readonly typography: Typography;
	/** The tags of the OpenType features that it is drawn with, such as "kern liga", or "" for none. */
	readonly features: string;
	/** The colour behind it, that of its highlight or else of its shading, or null. */
	readonly background: string | null;
	readonly shading: Shading | null;
	/** The line round it, or null. */
	readonly border: Border | null;
	/** The tag of the language its spelling is checked in, or null for text that is not checked. */
	readonly proofing: string | null;
}

/** The language of text that names none. */
export const USUAL_LANGUAGE = "en-GB";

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

/** The width of characters as their font has it, and the most it can be made, in per cent. */
const USUAL_SCALE = 100;
export const MOST_SCALE = 600;

const AUTOMATIC: PressColour = { hex: "#000000", theme: "Automatic" };
const AUTOMATIC_ON_DARK: PressColour = { hex: "#FFFFFF", theme: "Automatic" };
/** The brightness below which white text reads better on a colour than black. */
const DARK = 0.179;

function themeFontOf(fonts: XmlElement | undefined): TextLook["themeFont"] {
	const themed = fonts?.attributes["w:asciiTheme"];
	if (themed === undefined) return null;
	return themed.startsWith("major") ? "+Heading" : "+Body";
}

function fontOf(fonts: XmlElement | undefined, theme: Theme): string {
	const themed = themeFontOf(fonts);
	if (themed === null) return fonts?.attributes["w:ascii"] ?? USUAL_FONT;
	return themed === "+Heading" ? theme.fonts.heading : theme.fonts.body;
}

/** The width of characters in per cent, as far as the format lets it go. */
function scaleOf(properties: Properties): number {
	const scale = numberAttribute(properties.get("w:w"), "w:val", USUAL_SCALE);
	return Math.min(MOST_SCALE, Math.max(1, scale));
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

function highlightOf(properties: Properties): string | undefined {
	return HIGHLIGHTS[properties.get("w:highlight")?.attributes["w:val"] ?? ""];
}

/** The colour behind text where highlighting shows or does not, or null for none. */
export function backgroundOf(
	{ background, shading }: Pick<TextLook, "background" | "shading">,
	showsHighlight: boolean,
): string | null {
	return showsHighlight ? background : (shading?.hex ?? null);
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

/** How text with the character properties in force looks on `behind`, the colour that its paragraph or cell is filled with. */
export function readTextLook(
	properties: Properties,
	theme: Theme,
	behind: string | null = null,
): TextLook {
	const colour = { value: "val", theme: "themeColor" };
	const shading = readShading(properties.get("w:shd"), theme);
	const background = highlightOf(properties) ?? shading?.hex ?? null;
	const written = numberAttribute(properties.get("w:sz"), "w:val", 20) / 2;
	const size = Math.min(1638, Math.max(1, written));
	const spacing = pointsFromTwips(numberAttribute(properties.get("w:spacing"), "w:val", 0));
	const underline = { value: "color", theme: "themeColor" };
	return {
		font: fontOf(properties.get("w:rFonts"), theme),
		themeFont: themeFontOf(properties.get("w:rFonts")),
		size,
		bold: isOn(properties.get("w:b")),
		italic: isOn(properties.get("w:i")),
		underline: properties.get("w:u")?.attributes["w:val"] ?? "none",
		underlineColour: readColour(properties.get("w:u"), underline, theme) ?? null,
		strike: strikeOf(properties),
		colour:
			readColour(properties.get("w:color"), colour, theme) ?? automaticOn(background ?? behind),
		hidden: isOn(properties.get("w:vanish")),
		capitals: capitalsOf(properties),
		raised: raisedOf(properties),
		spacing,
		scale: scaleOf(properties),
		position: numberAttribute(properties.get("w:position"), "w:val", 0) / 2,
		kernedFrom: kernedFrom(properties),
		typography: readTypography(properties),
		features: featuresOf(properties, { size, spacing }),
		background,
		shading,
		border: readBorder(properties.get("w:bdr"), theme),
		proofing: proofingOf(properties),
	};
}

/** What the state tells of a look. */
export function textFormat(look: TextLook): TextFormat {
	const { font, size, bold, italic, underline, strike, colour } = look;
	return { font, size, bold, italic, underline, strike, colour };
}
