import { writtenSides } from "./indents.ts";
import {
	BODY_LEVEL,
	type BuiltInStyle,
	GALLERY_STYLES,
	STYLES_ON_USE,
	type StyleLook,
	type ThemedColour,
} from "./style-catalog.ts";
import { readStyles, type StyleSheet } from "./styles.ts";
import type { Theme } from "./theme.ts";
import { twipsOf } from "./units.ts";
import { partKept, themeColour } from "./written-colour.ts";
import { element, type XmlElement } from "./xml.ts";

const HEADING_FONTS = {
	"w:asciiTheme": "majorHAnsi",
	"w:eastAsiaTheme": "majorEastAsia",
	"w:hAnsiTheme": "majorHAnsi",
	"w:cstheme": "majorBidi",
};

/** An element that holds one value, as most of a style's do. */
function setting(name: string, value?: string | number): XmlElement {
	return element(name, { "w:val": value });
}

/** An element that names a style by its id, or none for a style that is not there. */
function naming(name: string, id: string | undefined): XmlElement[] {
	return id === undefined ? [] : [setting(name, id)];
}

/** The id that Word gives a built-in style. */
export function usualId(name: string): string {
	return name.replace(/[ ()]/g, "");
}

/** The name of the character style that goes with a linked style. */
export function twinName(name: string): string {
	return `${name} Char`;
}

/** A colour's value as six hex digits, and the attributes that tie it to the theme. */
function colourAttributes(colour: ThemedColour | string, theme: Theme) {
	if (typeof colour === "string") return { hex: colour, attributes: {} };
	const { theme: name, tint, shade } = colour;
	const kept = { tint: partKept(tint), shade: partKept(shade) };
	const hex = themeColour(name, kept, theme)?.hex ?? "#000000";
	return {
		hex: hex.slice(1),
		attributes: { "w:themeColor": name, "w:themeTint": tint, "w:themeShade": shade },
	};
}

function colours({ colour }: StyleLook, theme: Theme): XmlElement[] {
	if (colour === undefined) return [];
	const { hex, attributes } = colourAttributes(colour, theme);
	return [element("w:color", { "w:val": hex, ...attributes })];
}

function fonts({ headingFont, font }: StyleLook): XmlElement[] {
	if (headingFont) return [element("w:rFonts", HEADING_FONTS)];
	if (font === undefined) return [];
	return [element("w:rFonts", { "w:ascii": font, "w:hAnsi": font, "w:cs": font })];
}

function sizes(points: number): XmlElement[] {
	return [setting("w:sz", points * 2), setting("w:szCs", points * 2)];
}

/** The formatting that is on or off, for complex scripts too where they have their own. */
function switches({ bold, italic, capitals, smallCaps }: StyleLook): XmlElement[] {
	return [
		...(bold ? [setting("w:b"), setting("w:bCs")] : []),
		...(italic ? [setting("w:i"), setting("w:iCs")] : []),
		...(capitals ? [setting("w:caps")] : []),
		...(smallCaps ? [setting("w:smallCaps")] : []),
	];
}

/** The w:rPr of a style that looks some way. */
export function textProperties(look: StyleLook, theme: Theme): XmlElement {
	const { spread, kerned, size, underlined, superscript } = look;
	return element("w:rPr", {}, [
		...fonts(look),
		...switches(look),
		...colours(look, theme),
		...(spread === undefined ? [] : [setting("w:spacing", twipsOf(spread))]),
		...(kerned === undefined ? [] : [setting("w:kern", kerned * 2)]),
		...(size === undefined ? [] : sizes(size)),
		...(underlined ? [setting("w:u", "single")] : []),
		...(superscript ? [setting("w:vertAlign", "superscript")] : []),
	]);
}

function borders({ rules, colour }: StyleLook, theme: Theme): XmlElement[] {
	if (rules === undefined || colour === undefined) return [];
	const { hex, attributes } = colourAttributes(colour, theme);
	const width = { "w:val": "single", "w:sz": rules.width * 8, "w:space": rules.space ?? 10 };
	const line = { ...width, "w:color": hex, ...attributes };
	const lines = rules.sides.map((side) => element(`w:${side}`, line));
	return [element("w:pBdr", {}, lines)];
}

function shading({ behind }: StyleLook, theme: Theme): XmlElement[] {
	if (behind === undefined) return [];
	const { hex } = colourAttributes(behind, theme);
	return [
		element("w:shd", {
			...{ "w:val": "clear", "w:color": "auto", "w:fill": hex },
			...{ "w:themeFill": behind.theme, "w:themeFillTint": behind.tint },
		}),
	];
}

function tabStops({ tabs }: StyleLook): XmlElement[] {
	if (tabs === undefined) return [];
	const stops = tabs.map(([kind, position]) =>
		element("w:tab", { "w:val": kind, "w:pos": twipsOf(position) }),
	);
	return [element("w:tabs", {}, stops)];
}

function spacing({ before, after, lines }: StyleLook): XmlElement[] {
	if (before === undefined && after === undefined && lines === undefined) return [];
	const attributes = {
		"w:before": before === undefined ? undefined : twipsOf(before),
		"w:after": after === undefined ? undefined : twipsOf(after),
		"w:line": lines === undefined ? undefined : Math.round(lines * 240),
		"w:lineRule": lines === undefined ? undefined : "auto",
	};
	return [element("w:spacing", attributes)];
}

/** Puts all the paragraphs of a style in the list with the id `list`. */
function listed(list: string | undefined): XmlElement[] {
	return list === undefined ? [] : [element("w:numPr", {}, [setting("w:numId", list)])];
}

function paragraphProperties(look: StyleLook, theme: Theme, list?: string): XmlElement {
	const { outline, indent, joined, centred } = look;
	const isHeading = outline !== undefined && outline < BODY_LEVEL;
	return element("w:pPr", {}, [
		...(isHeading ? [setting("w:keepNext"), setting("w:keepLines")] : []),
		...listed(list),
		...borders(look, theme),
		...shading(look, theme),
		...tabStops(look),
		...spacing(look),
		...(indent === undefined ? [] : [element("w:ind", writtenSides(indent))]),
		...(joined ? [setting("w:contextualSpacing")] : []),
		...(centred ? [setting("w:jc", "center")] : []),
		...(outline === undefined ? [] : [setting("w:outlineLvl", outline)]),
	]);
}

function filled(...properties: readonly XmlElement[]): XmlElement[] {
	return properties.filter((each) => each.children.length > 0);
}

/** The ids that a document gives a style and those it names, undefined for one it does not have. */
interface StyleIds {
	readonly own: string;
	/** Its character style's, for a linked one. */
	readonly twin: string;
	readonly base: string | undefined;
	/** The one that its character style is based on. */
	readonly twinBase: string | undefined;
	readonly next: string | undefined;
	/** The list that its paragraphs are in. */
	readonly list?: string | undefined;
}

function characterTwin(style: BuiltInStyle, ids: StyleIds, text: XmlElement): XmlElement {
	const attributes = { "w:type": "character", "w:customStyle": 1, "w:styleId": ids.twin };
	return element("w:style", attributes, [
		setting("w:name", twinName(style.name)),
		...naming("w:basedOn", ids.twinBase),
		setting("w:link", ids.own),
		setting("w:uiPriority", style.priority),
		...filled(text),
	]);
}

/** A built-in style as a document's styles part holds it, a linked one's character style after it. */
export function writeStyle(style: BuiltInStyle, ids: StyleIds, theme: Theme): XmlElement[] {
	const { name, written = name, kind, priority } = style;
	const isLinked = kind === "linked";
	const type = kind === "character" ? "character" : "paragraph";
	const text = textProperties(style, theme);
	const own = element("w:style", { "w:type": type, "w:styleId": ids.own }, [
		setting("w:name", written),
		...naming("w:basedOn", ids.base),
		...naming("w:next", ids.next),
		...(isLinked ? [setting("w:link", ids.twin)] : []),
		setting("w:uiPriority", priority),
		setting(GALLERY_STYLES.includes(style) ? "w:qFormat" : "w:unhideWhenUsed"),
		...filled(paragraphProperties(style, theme, ids.list), text),
	]);
	return isLinked ? [own, characterTwin(style, ids, text)] : [own];
}

/** The ids of a style and those it names in a document that Press makes. */
function usualIds({ name, kind, basedOn, next, alone }: BuiltInStyle): StyleIds {
	const usualBase = kind === "character" ? "Default Paragraph Font" : "Normal";
	return {
		own: usualId(name),
		twin: usualId(twinName(name)),
		base: alone ? undefined : usualId(basedOn ?? usualBase),
		twinBase: usualId("Default Paragraph Font"),
		next: next === undefined ? undefined : usualId(next),
	};
}

/** A built-in style as a document that Press makes holds it, a linked one's character style after it. */
export function writeUsualStyle(style: BuiltInStyle, theme: Theme): XmlElement[] {
	return writeStyle(style, usualIds(style), theme);
}

/** The size of text and the space after paragraphs, in points, and the line spacing, in lines, where no style says otherwise. */
export interface DefaultLook {
	readonly size: number;
	readonly after: number;
	readonly lines: number;
}

/** What a new document has where no style says otherwise. */
export const USUAL_DEFAULTS: DefaultLook = { size: 12, after: 8, lines: 1.16 };

/** What text and paragraphs look like where no style says otherwise. */
export function writeDefaults({ size, after, lines }: DefaultLook): XmlElement {
	const fonts = {
		"w:asciiTheme": "minorHAnsi",
		"w:eastAsiaTheme": "minorEastAsia",
		"w:hAnsiTheme": "minorHAnsi",
		"w:cstheme": "minorBidi",
	};
	const language = { "w:val": "en-GB", "w:eastAsia": "en-US", "w:bidi": "ar-SA" };
	const text = [element("w:rFonts", fonts), ...sizes(size), element("w:lang", language)];
	return element("w:docDefaults", {}, [
		element("w:rPrDefault", {}, [element("w:rPr", {}, text)]),
		element("w:pPrDefault", {}, [element("w:pPr", {}, spacing({ after, lines }))]),
	]);
}

function defaultStyle(
	type: string,
	{ name, id = usualId(name) }: { name: string; id?: string },
	own: readonly XmlElement[],
): XmlElement {
	const attributes = { "w:type": type, "w:default": 1, "w:styleId": id };
	return element("w:style", attributes, [setting("w:name", name), ...own]);
}

/** The styles that text, tables and lists have when they name none. */
function defaultStyles(): XmlElement[] {
	const hidden = [
		setting("w:uiPriority", 99),
		setting("w:semiHidden"),
		setting("w:unhideWhenUsed"),
	];
	const margin = (side: string, width: number) =>
		element(`w:${side}`, { "w:w": width, "w:type": "dxa" });
	const table = element("w:tblPr", {}, [
		element("w:tblInd", { "w:w": 0, "w:type": "dxa" }),
		element("w:tblCellMar", {}, [
			margin("top", 0),
			margin("left", 108),
			margin("bottom", 0),
			margin("right", 108),
		]),
	]);
	return [
		defaultStyle("paragraph", { name: "Normal" }, [setting("w:qFormat")]),
		defaultStyle("character", { name: "Default Paragraph Font" }, hidden),
		defaultStyle("table", { name: "Normal Table", id: "TableNormal" }, [...hidden, table]),
		defaultStyle("numbering", { name: "No List" }, hidden),
	];
}

/** The root of the styles part of a new document in a theme. */
export function builtInStyles(theme: Theme, namespace: string): XmlElement {
	return element("w:styles", { "xmlns:w": namespace }, [
		writeDefaults(USUAL_DEFAULTS),
		...defaultStyles(),
		...GALLERY_STYLES.flatMap((style) => writeUsualStyle(style, theme)),
	]);
}

const BUILT_IN: readonly BuiltInStyle[] = [...GALLERY_STYLES, ...STYLES_ON_USE];

const sheets = new WeakMap<Theme, StyleSheet>();

/** All the built-in styles as they look in a theme, whether a document has them or not. */
export function builtInSheet(theme: Theme): StyleSheet {
	const known = sheets.get(theme);
	if (known !== undefined) return known;
	const written = BUILT_IN.flatMap((style) => writeUsualStyle(style, theme));
	const defaults = writeDefaults(USUAL_DEFAULTS);
	const root = element("w:styles", {}, [defaults, ...defaultStyles(), ...written]);
	const sheet = readStyles(root);
	sheets.set(theme, sheet);
	return sheet;
}

/** The built-in style with a name as Press shows it. Normal and the other default ones are not among them. */
export function builtInStyle(name: string): BuiltInStyle | undefined {
	return BUILT_IN.find((style) => style.name === name);
}
