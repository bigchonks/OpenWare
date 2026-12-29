import { withOnly, withoutProperties, withProperty } from "./properties.ts";
import type { StyleSheet } from "./styles.ts";
import type { TextFormatting } from "./text-formatting.ts";
import type { TextLook } from "./text-look.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

// What the text commands make of a piece of text's own properties. A property that its styles give
// already is taken away instead of written again.

/** The attributes of w:rFonts that name the font of Latin and of complex scripts. */
const FONT_ATTRIBUTES = [
	"w:ascii",
	"w:hAnsi",
	"w:cs",
	"w:asciiTheme",
	"w:hAnsiTheme",
	"w:cstheme",
	"w:eastAsiaTheme",
];

/** The names that text.font gives the theme's fonts, and what w:rFonts writes for them. */
const THEME_FONTS: Readonly<Record<string, string>> = { "+Heading": "major", "+Body": "minor" };

/** What clearing formatting and other styles leave of text's properties: its highlight, and what is no formatting. */
export const KEPT_FORMATTING: readonly string[] = [
	"w:highlight",
	"w:lang",
	"w:rtl",
	"w:cs",
	"w:noProof",
	"w:ins",
	"w:del",
	"w:moveFrom",
	"w:moveTo",
	"w:rPrChange",
];

/** The character styles that make links and the marks of notes what they are. */
const KEPT_STYLES = ["Hyperlink", "Followed Hyperlink", "Footnote Reference", "Endnote Reference"];

/** Text's own properties without formatting and character style. */
export function clearedText(styles: StyleSheet, { own }: Pick<TextFormatting, "own">): XmlElement {
	const style = styles.nameOf(findChild(own, "w:rStyle")?.attributes["w:val"]);
	return withOnly(
		own,
		KEPT_STYLES.includes(style ?? "") ? ["w:rStyle", ...KEPT_FORMATTING] : KEPT_FORMATTING,
	);
}

/** A property that is on, or one that turns off what a style turns on. */
export function switchElement(name: string, on: boolean): XmlElement {
	return element(name, on ? {} : { "w:val": 0 });
}

function withAll(own: XmlElement, properties: readonly XmlElement[]): XmlElement {
	return properties.reduce(withProperty, own);
}

/** Bold or italic switched on or off, for complex scripts too. */
function withSwitch(own: XmlElement, name: "w:b" | "w:i", state: { on: boolean; styled: boolean }) {
	const names = [name, `${name}Cs`];
	const plain = withoutProperties(own, ...names);
	if (state.on === state.styled) return plain;
	return withAll(
		plain,
		names.map((each) => switchElement(each, state.on)),
	);
}

export function withBold({ own, styled }: TextFormatting, on: boolean): XmlElement {
	return withSwitch(own, "w:b", { on, styled: styled.bold });
}

export function withItalic({ own, styled }: TextFormatting, on: boolean): XmlElement {
	return withSwitch(own, "w:i", { on, styled: styled.italic });
}

/** A single underline, or none. */
export function withUnderline({ own, styled }: TextFormatting, on: boolean): XmlElement {
	const plain = withoutProperties(own, "w:u");
	const wanted = on ? "single" : "none";
	if (styled.underline === wanted) return plain;
	return withProperty(plain, element("w:u", { "w:val": wanted }));
}

/** A single line through the text in place of a double one, or none. */
export function withStrike({ own, styled }: TextFormatting, on: boolean): XmlElement {
	const plain = withoutProperties(own, "w:strike", "w:dstrike");
	const wanted = on ? "single" : "none";
	if (styled.strike === wanted) return plain;
	const single = switchElement("w:strike", on);
	return withAll(
		plain,
		styled.strike === "double" ? [single, switchElement("w:dstrike", false)] : [single],
	);
}

/** Text above or below the line, or on it. */
export function withRaised(
	{ own, styled }: TextFormatting,
	raised: TextLook["raised"],
): XmlElement {
	const plain = withoutProperties(own, "w:vertAlign");
	if (styled.raised === raised) return plain;
	const value = raised === "none" ? "baseline" : raised;
	return withProperty(plain, element("w:vertAlign", { "w:val": value }));
}

/** A size in points, a whole number of halves. */
export function withSize({ own }: Pick<TextFormatting, "own">, size: number): XmlElement {
	const halves = { "w:val": size * 2 };
	return withAll(own, [element("w:sz", halves), element("w:szCs", halves)]);
}

/** A font by its name, or one of the theme's by the name text.font gives it. */
export function withFont({ own }: Pick<TextFormatting, "own">, font: string): XmlElement {
	const { attributes = {} } = findChild(own, "w:rFonts") ?? {};
	const kept = Object.entries(attributes).filter(([name]) => !FONT_ATTRIBUTES.includes(name));
	const themed = THEME_FONTS[font];
	const named =
		themed === undefined
			? { "w:ascii": font, "w:hAnsi": font, "w:cs": font }
			: {
					"w:asciiTheme": `${themed}HAnsi`,
					"w:hAnsiTheme": `${themed}HAnsi`,
					"w:eastAsiaTheme": `${themed}EastAsia`,
					"w:cstheme": `${themed}Bidi`,
				};
	return withProperty(own, element("w:rFonts", { ...Object.fromEntries(kept), ...named }));
}
