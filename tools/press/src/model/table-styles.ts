import { shadingElement, sideLine } from "./box-elements.ts";
import { textProperties } from "./built-in-styles.ts";
import { ensureStyle, type NeededStyle } from "./ensure-style.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { withProperty } from "./properties.ts";
import type { StyleSheet } from "./styles.ts";
import {
	type PartLook,
	type StyleBorder,
	TABLE_FAMILIES,
	TABLE_GRID,
	type TableStyleFamily,
} from "./table-style-catalog.ts";
import { colourElement, PICKER_COLOURS } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** A built-in table style: a family in one of its colours. */
export interface BuiltInTableStyle {
	readonly family: TableStyleFamily;
	/** The colour in its name, or undefined for Text 1 and for a style that comes in no other. */
	readonly accent: (typeof ACCENTS)[number] | undefined;
	/** Its name as Press shows it, such as Grid Table 4 - Accent 1. */
	readonly name: string;
}

/** The name of a table that has no style. */
export const NO_STYLE = "Table Normal";

/** The name that files give the style of tables that name none. */
const WRITTEN_NO_STYLE = "Normal Table";

const ACCENTS = PICKER_COLOURS.filter((name) => name.startsWith("Accent"));

/** The order that the schema gives the borders of a table and of a cell. */
const BORDER_ORDER: readonly StyleBorder[] = [
	...(["top", "left", "bottom", "right"] as const),
	...(["insideH", "insideV"] as const),
];

const NO_LINE = { "w:val": "nil" };

function stylesOf(family: TableStyleFamily): BuiltInTableStyle[] {
	const plain = { family, accent: undefined, name: family.name };
	if (family.group === "plain") return [plain];
	const inColours = ACCENTS.map((accent) => ({
		family,
		accent,
		name: `${family.name} - ${accent}`,
	}));
	return [plain, ...inColours];
}

/** The built-in table styles, in the order of the gallery. */
export const BUILT_IN_TABLE_STYLES: readonly BuiltInTableStyle[] = TABLE_FAMILIES.flatMap(stylesOf);

const BY_NAME = new Map(BUILT_IN_TABLE_STYLES.map((style) => [style.name, style]));

/** The built-in table style with a name, or undefined where there is none. */
export function builtInTableStyle(name: string): BuiltInTableStyle | undefined {
	return BY_NAME.get(name);
}

// Writing a style

function borderElements(borders: PartLook["borders"] = {}, theme: Theme): XmlElement[] {
	return BORDER_ORDER.flatMap((side) => {
		const line = borders[side];
		if (line === undefined) return [];
		return [element(`w:${side}`, line === null ? NO_LINE : sideLine(line, theme))];
	});
}

function textElement({ colour, capitals, ...look }: PartLook, theme: Theme): XmlElement {
	const plain = textProperties(look, theme);
	const cased = capitals ? withProperty(plain, element("w:caps")) : plain;
	const property = colour === undefined ? undefined : colourElement(colour, theme);
	return property === undefined ? cased : withProperty(cased, property);
}

function fillElements({ fill }: PartLook, theme: Theme): XmlElement[] {
	if (fill === undefined) return [];
	const shading = shadingElement({ fill, pattern: "Clear", patternColour: "Automatic" }, theme);
	return shading === null ? [] : [shading];
}

/** Elements without those that hold nothing. */
function filled(...holders: readonly XmlElement[]): XmlElement[] {
	return holders.filter(({ children }) => children.length > 0);
}

function partElement(name: string, look: PartLook, theme: Theme): XmlElement {
	const paragraph = look.isRight ? [element("w:jc", { "w:val": "right" })] : [];
	const borders = filled(element("w:tcBorders", {}, borderElements(look.borders, theme)));
	return element(
		"w:tblStylePr",
		{ "w:type": name },
		filled(
			element("w:pPr", {}, paragraph),
			textElement(look, theme),
			element("w:tcPr", {}, [...borders, ...fillElements(look, theme)]),
		),
	);
}

/** Paragraphs in a table are single spaced, with no space after them. */
const SPACING = element("w:spacing", { "w:after": 0, "w:line": 240, "w:lineRule": "auto" });

/** Every band is one row or column. */
const BAND_SIZES = ["w:tblStyleRowBandSize", "w:tblStyleColBandSize"].map((name) =>
	element(name, { "w:val": 1 }),
);

/** The name that files give a style. */
function writtenName({ family, accent }: BuiltInTableStyle): string {
	const name = family.written ?? family.name;
	return accent === undefined ? name : `${name} ${accent}`;
}

function writeStyle(style: BuiltInTableStyle, theme: Theme) {
	const { family, accent = "Text 1" } = style;
	const { whole, parts } = family.look(accent);
	return (id: string, base: string | undefined): XmlElement => {
		const borders = element("w:tblBorders", {}, borderElements(whole.borders, theme));
		const written = Object.entries(parts).map(([name, look]) => partElement(name, look, theme));
		return element("w:style", { "w:type": "table", "w:styleId": id }, [
			element("w:name", { "w:val": writtenName(style) }),
			...(base === undefined ? [] : [element("w:basedOn", { "w:val": base })]),
			element("w:uiPriority", { "w:val": family.priority }),
			element("w:pPr", {}, [SPACING]),
			...filled(
				textElement(whole, theme),
				element("w:tblPr", {}, [...(written.length === 0 ? [] : BAND_SIZES), ...filled(borders)]),
				element("w:tcPr", {}, fillElements(whole, theme)),
			),
			...written,
		]);
	};
}

/** A built-in style's element, for a document that need not have it. */
export function tableStyleElement(style: BuiltInTableStyle, theme: Theme): XmlElement {
	return writeStyle(style, theme)(style.name, undefined);
}

// The styles of a document

/** The names of the table styles that a document has besides the built-in ones, such as the user's own. */
export function ownTableStyles({ entries }: StyleSheet): string[] {
	const own = entries.filter(({ type, name, isDefault }) => {
		return type === "table" && !isDefault && name !== WRITTEN_NO_STYLE && !BY_NAME.has(name);
	});
	return own.map(({ name }) => name);
}

/** The names of all the table styles that a document can use, in the order of the gallery. */
export function listedTableStyles(styles: StyleSheet): string[] {
	return [...ownTableStyles(styles), ...BUILT_IN_TABLE_STYLES.map(({ name }) => name)];
}

/** The name of a table's style as Press shows it. */
export function tableStyleName(styles: StyleSheet, id: string | undefined): string {
	const name = styles.nameOf(id);
	return name === undefined || name === WRITTEN_NO_STYLE ? NO_STYLE : name;
}

/** A document that table styles are added to, whose theme colours them. */
type StyledDocument = Pick<OpenDocument, "pack" | "main" | "looks">;

/** A document's package with a style in it, and the style's id. */
interface Ensured {
	readonly pack: OfficePackage;
	readonly id: string;
}

function neededStyle(style: BuiltInTableStyle, theme: Theme): NeededStyle {
	const { name } = style;
	const id = name.replace("Colourful", "Colorful");
	return { name, type: "table", id, write: writeStyle(style, theme) };
}

/** The document's package with the style of new tables, and the id of that. */
export function withTableGrid(document: StyledDocument): Ensured {
	const style = { family: TABLE_GRID, accent: undefined, name: TABLE_GRID.name };
	return ensureStyle(document, neededStyle(style, document.looks.theme));
}

/** The id of the table style with a name and the document's package, with the style where it is a built-in one that it did not have. Undefined where there is none. */
export function ensureTableStyle(document: StyledDocument, name: string): Ensured | undefined {
	const { pack, looks } = document;
	const known = looks.styles.entries.find((each) => each.type === "table" && each.name === name);
	if (known !== undefined) return { pack, id: known.id };
	const style = BY_NAME.get(name);
	return style && ensureStyle(document, neededStyle(style, looks.theme));
}
