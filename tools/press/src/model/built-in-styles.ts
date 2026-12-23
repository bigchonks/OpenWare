import { partKept, themeColour } from "./text-look.ts";
import type { Theme } from "./theme.ts";
import { twipsOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** A colour of the theme, lighter by a tint or darker by a shade, each two hex digits as files write them. */
interface StyleColour {
	readonly theme: string;
	readonly tint?: string;
	readonly shade?: string;
}

/** What a built-in style sets. Lengths are points. */
interface StyleLook {
	readonly headingFont?: boolean;
	readonly size?: number;
	readonly bold?: boolean;
	readonly italic?: boolean;
	readonly smallCaps?: boolean;
	readonly colour?: StyleColour;
	/** The space added between characters. */
	readonly spread?: number;
	/** The size from which pairs of characters are kerned. */
	readonly kerned?: number;
	readonly before?: number;
	readonly after?: number;
	readonly lines?: number;
	readonly indent?: { readonly left: number; readonly right?: number };
	readonly centred?: boolean;
	/** Lines above and below it, in its colour. */
	readonly ruled?: boolean;
	/** No space between paragraphs of the style. */
	readonly joined?: boolean;
	/** Its outline level, from 0; it stays with the next paragraph then. */
	readonly outline?: number;
}

interface BuiltInStyle extends StyleLook {
	readonly name: string;
	/** Its name in files where that differs. */
	readonly written?: string;
	/** A linked style is a paragraph style with a character style of the same look. */
	readonly kind: "paragraph" | "character" | "linked";
	/** The name of the style a paragraph after it gets. */
	readonly next?: string;
	/** Based on no other style. */
	readonly alone?: boolean;
	/** Its place in lists of styles, the smaller first. */
	readonly priority: number;
}

const ACCENT: StyleColour = { theme: "accent1", shade: "BF" };
const grey = (tint: string): StyleColour => ({ theme: "text1", tint });

const HEADINGS: readonly StyleLook[] = [
	{ headingFont: true, size: 20, colour: ACCENT, before: 18, after: 4 },
	{ headingFont: true, size: 16, colour: ACCENT, before: 8, after: 4 },
	{ headingFont: true, size: 14, colour: ACCENT, before: 8, after: 4 },
	{ italic: true, colour: ACCENT, before: 4, after: 2 },
	{ colour: ACCENT, before: 4, after: 2 },
	{ italic: true, colour: grey("A6"), before: 2, after: 0 },
	{ colour: grey("A6"), before: 2, after: 0 },
	{ italic: true, colour: grey("D9"), after: 0 },
	{ colour: grey("D9"), after: 0 },
];

const LINKED = { kind: "linked", next: "Normal" } as const;

/** The styles every new document has besides Normal, as the Styles gallery lists them. */
const STYLES: readonly BuiltInStyle[] = [
	{ name: "No Spacing", kind: "paragraph", alone: true, priority: 1, after: 0, lines: 1 },
	...HEADINGS.map((look, index) => ({
		...{ ...LINKED, ...look, outline: index, priority: 9 },
		...{ name: `Heading ${index + 1}`, written: `heading ${index + 1}` },
	})),
	{
		...{ ...LINKED, name: "Title", priority: 10, headingFont: true, size: 28 },
		...{ spread: -0.5, kerned: 14, after: 4, lines: 1, joined: true },
	},
	{ ...LINKED, name: "Subtitle", priority: 11, size: 14, colour: grey("A6"), spread: 0.75 },
	{
		...{ ...LINKED, name: "Quote", priority: 29, italic: true, colour: grey("BF") },
		...{ before: 8, after: 8, centred: true },
	},
	{
		...{ ...LINKED, name: "Intense Quote", priority: 30, italic: true, colour: ACCENT },
		...{ before: 18, after: 18, centred: true, ruled: true, indent: { left: 43.2, right: 43.2 } },
	},
	{ name: "List Paragraph", kind: "paragraph", priority: 34, indent: { left: 36 }, joined: true },
	{ name: "Subtle Emphasis", kind: "character", priority: 19, italic: true, colour: grey("BF") },
	{ name: "Emphasis", kind: "character", priority: 20, italic: true },
	{ name: "Intense Emphasis", kind: "character", priority: 21, italic: true, colour: ACCENT },
	{ name: "Strong", kind: "character", priority: 22, bold: true },
	{
		name: "Subtle Reference",
		kind: "character",
		priority: 31,
		smallCaps: true,
		colour: grey("A6"),
	},
	{
		...{ name: "Intense Reference", kind: "character", priority: 32, bold: true },
		...{ smallCaps: true, colour: ACCENT, spread: 0.25 },
	},
	{ name: "Book Title", kind: "character", priority: 33, bold: true, italic: true, spread: 0.25 },
];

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

function idOf(name: string): string {
	return name.replaceAll(" ", "");
}

function colourAttributes({ theme: name, tint, shade }: StyleColour, theme: Theme) {
	const kept = { tint: partKept(tint), shade: partKept(shade) };
	const hex = themeColour(name, kept, theme)?.hex ?? "#000000";
	return {
		hex: hex.slice(1),
		attributes: { "w:themeColor": name, "w:themeTint": tint, "w:themeShade": shade },
	};
}

function sizes(points: number): XmlElement[] {
	return [setting("w:sz", points * 2), setting("w:szCs", points * 2)];
}

function textProperties(look: StyleLook, theme: Theme): XmlElement {
	const { headingFont, bold, italic, smallCaps, colour, spread, kerned, size } = look;
	const drawn = colour && colourAttributes(colour, theme);
	return element("w:rPr", {}, [
		...(headingFont ? [element("w:rFonts", HEADING_FONTS)] : []),
		...(bold ? [setting("w:b"), setting("w:bCs")] : []),
		...(italic ? [setting("w:i"), setting("w:iCs")] : []),
		...(smallCaps ? [setting("w:smallCaps")] : []),
		...(drawn ? [element("w:color", { "w:val": drawn.hex, ...drawn.attributes })] : []),
		...(spread === undefined ? [] : [setting("w:spacing", twipsOf(spread))]),
		...(kerned === undefined ? [] : [setting("w:kern", kerned * 2)]),
		...(size === undefined ? [] : sizes(size)),
	]);
}

function rules(colour: StyleColour, theme: Theme): XmlElement {
	const { hex, attributes } = colourAttributes(colour, theme);
	const line = { "w:val": "single", "w:sz": 4, "w:space": 10, "w:color": hex, ...attributes };
	return element("w:pBdr", {}, [element("w:top", line), element("w:bottom", line)]);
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

function paragraphProperties(look: StyleLook, theme: Theme): XmlElement {
	const { outline, ruled, colour, indent, joined, centred } = look;
	const right = indent?.right === undefined ? undefined : twipsOf(indent.right);
	return element("w:pPr", {}, [
		...(outline === undefined ? [] : [setting("w:keepNext"), setting("w:keepLines")]),
		...(ruled && colour ? [rules(colour, theme)] : []),
		...spacing(look),
		...(indent ? [element("w:ind", { "w:left": twipsOf(indent.left), "w:right": right })] : []),
		...(joined ? [setting("w:contextualSpacing")] : []),
		...(centred ? [setting("w:jc", "center")] : []),
		...(outline === undefined ? [] : [setting("w:outlineLvl", outline)]),
	]);
}

function filled(...properties: readonly XmlElement[]): XmlElement[] {
	return properties.filter((each) => each.children.length > 0);
}

function characterTwin(style: BuiltInStyle, text: XmlElement): XmlElement {
	const id = idOf(style.name);
	const attributes = { "w:type": "character", "w:customStyle": 1, "w:styleId": `${id}Char` };
	return element("w:style", attributes, [
		setting("w:name", `${style.name} Char`),
		setting("w:basedOn", "DefaultParagraphFont"),
		setting("w:link", id),
		setting("w:uiPriority", style.priority),
		...filled(text),
	]);
}

function writeStyle(style: BuiltInStyle, theme: Theme): XmlElement[] {
	const { name, kind, next, alone, priority } = style;
	const id = idOf(name);
	const isCharacter = kind === "character";
	const base = isCharacter ? "DefaultParagraphFont" : "Normal";
	const text = textProperties(style, theme);
	const type = isCharacter ? "character" : "paragraph";
	const own = element("w:style", { "w:type": type, "w:styleId": id }, [
		setting("w:name", style.written ?? name),
		...(alone ? [] : [setting("w:basedOn", base)]),
		...(next === undefined ? [] : [setting("w:next", idOf(next))]),
		...(kind === "linked" ? [setting("w:link", `${id}Char`)] : []),
		setting("w:uiPriority", priority),
		setting("w:qFormat"),
		...filled(paragraphProperties(style, theme), text),
	]);
	return kind === "linked" ? [own, characterTwin(style, text)] : [own];
}

/** What text and paragraphs look like where no style says otherwise. */
function defaults(): XmlElement {
	const fonts = {
		"w:asciiTheme": "minorHAnsi",
		"w:eastAsiaTheme": "minorEastAsia",
		"w:hAnsiTheme": "minorHAnsi",
		"w:cstheme": "minorBidi",
	};
	const language = { "w:val": "en-GB", "w:eastAsia": "en-US", "w:bidi": "ar-SA" };
	const text = [element("w:rFonts", fonts), ...sizes(12), element("w:lang", language)];
	const lines = element("w:spacing", { "w:after": 160, "w:line": 278, "w:lineRule": "auto" });
	return element("w:docDefaults", {}, [
		element("w:rPrDefault", {}, [element("w:rPr", {}, text)]),
		element("w:pPrDefault", {}, [element("w:pPr", {}, [lines])]),
	]);
}

function defaultStyle(
	type: string,
	{ name, id = idOf(name) }: { name: string; id?: string },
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
		defaults(),
		...defaultStyles(),
		...STYLES.flatMap((style) => writeStyle(style, theme)),
	]);
}
