import { themeColourName } from "../../harness/office/colour.ts";
import type { OfficeTheme } from "../../harness/office/theme.ts";
import { find, findAll, numberAt, type XmlElement } from "../../harness/office/xml.ts";

// The styles and the document's defaults of a .docx file, and the formatting they and a text's own
// properties give together, in the words of the state (PressTextFormat, PressParagraph).

/** The properties in force by element name, such as w:jc or w:sz; the last layer that sets one wins. */
export type Properties = Readonly<Record<string, XmlElement>>;

export interface DocxColour {
	/** #RRGGBB as w:color's w:val gives it, or #000000 for auto. */
	readonly hex: string;
	/** Automatic, the theme colour as the picker names it, such as Accent 1, Darker 25%, or null. */
	readonly theme: string | null;
}

export interface DocxTextFormat {
	readonly font: string;
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	readonly underline: string;
	readonly strike: "none" | "single" | "double";
	readonly colour: DocxColour;
	/** Every run property in force, for what the fields above leave out, such as w:highlight or w:lang. */
	readonly properties: Properties;
}

export interface DocxParagraphFormat {
	readonly align: "left" | "centre" | "right" | "justified" | "distributed";
	readonly indent: { readonly left: number; readonly right: number; readonly firstLine: number };
	readonly spacing: {
		readonly before: number;
		readonly after: number;
		readonly line: {
			readonly rule: "multiple" | "at-least" | "exactly";
			readonly value: number;
		};
	};
	/** Every paragraph property in force, such as w:keepNext, w:outlineLvl or w:tabs. */
	readonly properties: Properties;
}

export interface DocxStyle extends DocxParagraphFormat, DocxTextFormat {
	/** w:styleId, such as Heading1. */
	readonly id: string;
	/** Its name as Press shows it, such as Heading 1 for Word's heading 1. */
	readonly name: string;
	readonly type: "paragraph" | "character" | "table" | "numbering";
	/** The names of the styles it is based on, linked to and followed by, or null. */
	readonly basedOn: string | null;
	readonly link: string | null;
	readonly next: string | null;
	/** w:default 1 and w:customStyle 1. */
	readonly isDefault: boolean;
	readonly custom: boolean;
	/** The w:style element, holding what the style sets itself. */
	readonly xml: XmlElement;
}

/** The value of a property that is on or off: true when it is there without w:val 0, false or off. */
export function isOn(property: XmlElement | undefined): boolean {
	if (property === undefined) return false;
	return !["0", "false", "off", "none"].includes(property.attributes["w:val"] ?? "1");
}

const RENAMED: Record<string, string> = {
	"annotation text": "Comment Text",
	"annotation reference": "Comment Reference",
	"annotation subject": "Comment Subject",
	FollowedHyperlink: "Followed Hyperlink",
};

/** A style's name as Press shows it: Word writes some built-in ones in small letters, such as heading 1 and toc 1. */
export function styleName(written: string): string {
	const renamed = RENAMED[written];
	if (renamed !== undefined) return renamed;
	const builtIn =
		/^(heading|toc|index|toa|header|footer|caption|footnote|endnote|table of|page number|line number|envelope)\b/;
	if (!builtIn.test(written)) return written;
	return written
		.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
		.replace(/^To([ca])\b/i, (_, letter: string) => `TO${letter.toUpperCase()}`)
		.replace(" Of ", " of ");
}

/** The properties whose attributes a later layer changes one by one. */
const MERGED = new Set(["w:rFonts", "w:ind", "w:spacing", "w:lang"]);
/** Attributes that set the same thing, so a later layer's takes the place of an earlier one's. */
const REPLACES: Record<string, readonly string[]> = {
	"w:ascii": ["w:asciiTheme"],
	"w:asciiTheme": ["w:ascii"],
	"w:hAnsi": ["w:hAnsiTheme"],
	"w:hAnsiTheme": ["w:hAnsi"],
	"w:hanging": ["w:firstLine"],
	"w:firstLine": ["w:hanging"],
	"w:left": ["w:start"],
	"w:start": ["w:left"],
	"w:right": ["w:end"],
	"w:end": ["w:right"],
};

function merged(before: XmlElement | undefined, after: XmlElement): XmlElement {
	if (before === undefined || !MERGED.has(after.name)) return after;
	const replaced = new Set(Object.keys(after.attributes).flatMap((name) => REPLACES[name] ?? []));
	const kept = Object.entries(before.attributes).filter(([name]) => !replaced.has(name));
	return { ...after, attributes: { ...Object.fromEntries(kept), ...after.attributes } };
}

/** `layers` of w:pPr or w:rPr elements put together, the last one strongest. */
export function layered(...layers: (XmlElement | Properties | undefined)[]): Properties {
	const together: Record<string, XmlElement> = {};
	for (const layer of layers) {
		if (layer === undefined) continue;
		const list = Array.isArray(layer.children)
			? (layer as XmlElement).children
			: Object.values(layer as Properties);
		for (const property of list)
			together[property.name] = merged(together[property.name], property);
	}
	return together;
}

const TOGGLES = ["w:b", "w:i", "w:caps", "w:smallCaps", "w:strike", "w:dstrike", "w:vanish"];

/** Character properties of a paragraph with those of a character style in it: a toggle both turn on is off (ECMA-376, 17.7.3). */
function toggled(paragraph: Properties, character: Properties): Properties {
	const both = TOGGLES.filter((name) => isOn(paragraph[name]) && isOn(character[name]));
	const off = both.map((name): [string, XmlElement] => [
		name,
		{ name, attributes: { "w:val": "0" }, children: [], text: "" },
	]);
	return { ...layered(paragraph, character), ...Object.fromEntries(off) };
}

/** A w:color element as the state gives a colour. */
export function colourOf(element: XmlElement | undefined): DocxColour {
	const value = element?.attributes["w:val"] ?? "auto";
	const theme = element?.attributes["w:themeColor"];
	const hex = value === "auto" ? "#000000" : `#${value.toUpperCase()}`;
	if (theme === undefined) return { hex, theme: value === "auto" ? "Automatic" : null };
	const part = (name: string) =>
		Number.parseInt(element?.attributes[`w:${name}`] ?? "FF", 16) / 255;
	return { hex, theme: themeColourName(theme, part("themeTint"), part("themeShade")) };
}

function fontOf(fonts: XmlElement | undefined, theme: OfficeTheme | null): string {
	const themed = fonts?.attributes["w:asciiTheme"];
	if (themed === undefined) return fonts?.attributes["w:ascii"] ?? "Times New Roman";
	return (themed.startsWith("major") ? theme?.fonts.major : theme?.fonts.minor) ?? "";
}

/** A run's look from the properties in force. */
export function textFormat(properties: Properties, theme: OfficeTheme | null): DocxTextFormat {
	const strike = isOn(properties["w:strike"]) ? "single" : "none";
	return {
		font: fontOf(properties["w:rFonts"], theme),
		size: (numberAt(properties["w:sz"], "w:val") ?? 20) / 2,
		bold: isOn(properties["w:b"]),
		italic: isOn(properties["w:i"]),
		underline: properties["w:u"]?.attributes["w:val"] ?? "none",
		strike: isOn(properties["w:dstrike"]) ? "double" : strike,
		colour: colourOf(properties["w:color"]),
		properties,
	};
}

const ALIGNMENTS: Record<string, DocxParagraphFormat["align"]> = {
	center: "centre",
	right: "right",
	end: "right",
	both: "justified",
	distribute: "distributed",
};

const twips = (element: XmlElement | undefined, name: string) =>
	(numberAt(element, name) ?? 0) / 20;

function lineOf(spacing: XmlElement | undefined): DocxParagraphFormat["spacing"]["line"] {
	const written = numberAt(spacing, "w:line") ?? 240;
	const rule = spacing?.attributes["w:lineRule"] ?? "auto";
	if (rule === "auto") return { rule: "multiple", value: written / 240 };
	return { rule: rule === "exact" ? "exactly" : "at-least", value: written / 20 };
}

/** A paragraph's look from the properties in force. */
export function paragraphFormat(properties: Properties): DocxParagraphFormat {
	const [indent, spacing] = [properties["w:ind"], properties["w:spacing"]];
	return {
		align: ALIGNMENTS[properties["w:jc"]?.attributes["w:val"] ?? ""] ?? "left",
		indent: {
			left: twips(indent, "w:left") || twips(indent, "w:start"),
			right: twips(indent, "w:right") || twips(indent, "w:end"),
			firstLine: twips(indent, "w:firstLine") - twips(indent, "w:hanging"),
		},
		spacing: {
			before: twips(spacing, "w:before"),
			after: twips(spacing, "w:after"),
			line: lineOf(spacing),
		},
		properties,
	};
}

/** What the styles of a file give a paragraph and its runs. */
export interface StyleSheet {
	readonly styles: readonly DocxStyle[];
	/** The style with an id, or undefined. */
	byId(id: string | undefined): DocxStyle | undefined;
	/** The paragraph properties of a w:p whose own are `own`, in a table of style `table`, with `level`'s, its list level's. */
	paragraph(own: XmlElement | undefined, table?: string, level?: XmlElement): Properties;
	/** The character properties of a run whose own are `own`, in a paragraph with the w:pPr `paragraph`. */
	run(own: XmlElement | undefined, paragraph: XmlElement | undefined, table?: string): Properties;
}

/** Reads word/styles.xml's root; without one every style and default is empty. */
export function readStyles(root: XmlElement | undefined, theme: OfficeTheme | null): StyleSheet {
	const written = new Map(
		findAll(root, "w:style").map((style) => [style.attributes["w:styleId"] ?? "", style]),
	);
	const defaults = {
		"w:pPr": find(root, "w:docDefaults/w:pPrDefault/w:pPr"),
		"w:rPr": find(root, "w:docDefaults/w:rPrDefault/w:rPr"),
	};
	const defaultOf = (type: string) =>
		[...written].find(
			([, style]) =>
				style.attributes["w:type"] === type &&
				["1", "true"].includes(style.attributes["w:default"] ?? ""),
		)?.[0];
	/** What a style and those it is based on set of w:pPr or w:rPr. */
	const chain = (id: string | undefined, part: "w:pPr" | "w:rPr", depth = 0): Properties => {
		const style = id === undefined ? undefined : written.get(id);
		if (style === undefined || depth > 20) return {};
		const base = find(style, "w:basedOn")?.attributes["w:val"];
		return layered(chain(base, part, depth + 1), find(style, part));
	};
	const paragraphStyle = (own: XmlElement | undefined) =>
		find(own, "w:pStyle")?.attributes["w:val"] ?? defaultOf("paragraph");
	const nameOf = (id: string | undefined) => {
		const style = id === undefined ? undefined : written.get(id);
		return style === undefined ? null : styleName(find(style, "w:name")?.attributes["w:val"] ?? "");
	};
	const read = (id: string, xml: XmlElement): DocxStyle => ({
		...paragraphFormat(layered(defaults["w:pPr"], chain(id, "w:pPr"))),
		...textFormat(layered(defaults["w:rPr"], chain(id, "w:rPr")), theme),
		properties: layered(chain(id, "w:pPr"), chain(id, "w:rPr")),
		id,
		name: nameOf(id) ?? "",
		type: (xml.attributes["w:type"] ?? "paragraph") as DocxStyle["type"],
		basedOn: nameOf(find(xml, "w:basedOn")?.attributes["w:val"]),
		link: nameOf(find(xml, "w:link")?.attributes["w:val"]),
		next: nameOf(find(xml, "w:next")?.attributes["w:val"]),
		isDefault: ["1", "true"].includes(xml.attributes["w:default"] ?? ""),
		custom: ["1", "true"].includes(xml.attributes["w:customStyle"] ?? ""),
		xml,
	});
	const styles = [...written].map(([id, xml]) => read(id, xml));
	return {
		styles,
		byId: (id) => styles.find((style) => style.id === id),
		paragraph: (own, table, level) => {
			const list = find(level, "w:pPr");
			const styled = chain(paragraphStyle(own), "w:pPr");
			const direct = find(own, "w:numPr") !== undefined;
			const layers = direct ? [styled, list] : [list, styled];
			return layered(defaults["w:pPr"], chain(table, "w:pPr"), ...layers, own);
		},
		run: (own, paragraph, table) => {
			const character = chain(find(own, "w:rStyle")?.attributes["w:val"], "w:rPr");
			const around = layered(
				defaults["w:rPr"],
				chain(table, "w:rPr"),
				chain(paragraphStyle(paragraph), "w:rPr"),
			);
			return layered(toggled(around, character), own);
		},
	};
}
