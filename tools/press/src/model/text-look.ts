import type { PressColour, PressTextFormat } from "@openware/tool-sdk/headless";
import { type Border, readBorder } from "./border.ts";
import { brightnessOf, rgbOf } from "./colour-maths.ts";
import { isOn, type Properties } from "./properties.ts";
import { readShading, type Shading } from "./shading.ts";
import type { Theme } from "./theme.ts";
import { pointsFromTwips } from "./units.ts";
import { readColour } from "./written-colour.ts";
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

const AUTOMATIC: PressColour = { hex: "#000000", theme: "Automatic" };
const AUTOMATIC_ON_DARK: PressColour = { hex: "#FFFFFF", theme: "Automatic" };
/** The brightness below which white text reads better on a colour than black. */
const DARK = 0.179;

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

function highlightOf(properties: Properties): string | undefined {
	return HIGHLIGHTS[properties.get("w:highlight")?.attributes["w:val"] ?? ""];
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
	const size = numberAttribute(properties.get("w:sz"), "w:val", 20) / 2;
	return {
		font: fontOf(properties.get("w:rFonts"), theme),
		size: Math.min(1638, Math.max(1, size)),
		bold: isOn(properties.get("w:b")),
		italic: isOn(properties.get("w:i")),
		underline: properties.get("w:u")?.attributes["w:val"] ?? "none",
		strike: strikeOf(properties),
		colour:
			readColour(properties.get("w:color"), colour, theme) ?? automaticOn(background ?? behind),
		hidden: isOn(properties.get("w:vanish")),
		capitals: capitalsOf(properties),
		raised: raisedOf(properties),
		spacing: pointsFromTwips(numberAttribute(properties.get("w:spacing"), "w:val", 0)),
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
