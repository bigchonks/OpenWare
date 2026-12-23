import { expect } from "vitest";
import type { PressIn } from "../../../packages/tool-sdk/src/headless/index.ts";
import { randomHex } from "../../harness/office/look.ts";
import { type ImageInfo, imageInfo } from "../../harness/office/pictures.ts";
import type { Theme, ThemeColours } from "../../harness/office/theme.ts";
import {
	type Docx,
	type DocxParagraph,
	descendants,
	find,
	findAll,
	type HeaderKind,
	isOn,
	type MadeDocument,
	numberAt,
	type ParagraphSpec,
	type Press,
	paragraphAt,
	type random,
	textsIn,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of styles and design (press.styles to press.cover-pages) share beyond support.ts:
// the twelve built-in themes as Design > Themes gives them, seeded themes, variants of the made
// documents, and what styles.xml, the headers' VML and the page background hold.

export { randomHex } from "../../harness/office/look.ts";

type Values = ReturnType<typeof random>;

/** A built-in theme as the notes of its item in Design > Themes give it, with its effect scheme's name. */
export interface BuiltInTheme extends Theme {
	readonly effects: string;
}

const KEYS = [
	"dark1",
	"light1",
	"dark2",
	"light2",
	"accent1",
	"accent2",
	"accent3",
	"accent4",
	"accent5",
	"accent6",
	"hyperlink",
	"followedHyperlink",
] as const;

const coloursOf = (hex: (index: number) => string): ThemeColours =>
	Object.fromEntries(KEYS.map((key, index) => [key, hex(index)])) as unknown as ThemeColours;

function theme(
	name: string,
	hexes: string,
	[heading, body]: readonly [string, string],
	effects: string,
): BuiltInTheme {
	const values = hexes.split(" ");
	return { name, colours: coloursOf((index) => `#${values[index]}`), heading, body, effects };
}

/** The twelve built-in themes in Design > Themes' order. */
export const THEMES: readonly BuiltInTheme[] = [
	theme(
		"Openware",
		"111827 FFFFFF 1E293B F1F5F9 2563EB EA580C 16A34A CA8A04 9333EA 0891B2 2563EB 7C3AED",
		["Inter", "Inter"],
		"Flat",
	),
	theme(
		"Slate",
		"0F172A F8FAFC 334155 CBD5E1 475569 0284C7 D97706 059669 DC2626 7C3AED 0284C7 6D28D9",
		["Montserrat", "Open Sans"],
		"Subtle Shadow",
	),
	theme(
		"Harbor",
		"0B1F33 FFFFFF 12395B E6EEF5 1D4E89 00A6A6 F2A541 E4572E 76B041 5C4D7D 1D4E89 5C4D7D",
		["Source Serif 4", "Source Sans 3"],
		"Flat",
	),
	theme(
		"Meadow",
		"1B2E1F FFFFFF 2F4F2F EEF5E9 4D7C0F 65A30D CA8A04 B45309 15803D 0369A1 0369A1 6B21A8",
		["Noto Serif", "Noto Sans"],
		"Subtle Shadow",
	),
	theme(
		"Ember",
		"1C1917 FFFBF5 7C2D12 FDE7D6 EA580C DC2626 F59E0B B91C1C A16207 78350F C2410C 9A3412",
		["Playfair Display", "Source Sans 3"],
		"Raised",
	),
	theme(
		"Paper",
		"000000 FFFFFF 3F4A5A ECEAE6 3B6FB6 E07B39 9E9E9E F2B705 4E9AD1 6AA84F 1155CC 7B4F9E",
		["Caladea", "Carlito"],
		"Flat",
	),
	theme(
		"Night",
		"0B1120 F8FAFC 1E293B CBD5E1 38BDF8 F472B6 A3E635 FACC15 FB923C C084FC 38BDF8 C084FC",
		["Roboto", "Roboto"],
		"Glow",
	),
	theme(
		"Studio",
		"18181B FFFFFF 3F3F46 F4F4F5 E11D48 52525B F97316 0EA5E9 84CC16 A855F7 E11D48 9F1239",
		["Playfair Display", "Lato"],
		"Bold Lines",
	),
	theme(
		"Mosaic",
		"1F2937 FFFFFF 374151 FEF3C7 DB2777 F59E0B 10B981 3B82F6 8B5CF6 EF4444 3B82F6 8B5CF6",
		["Montserrat", "Roboto"],
		"Reflection",
	),
	theme(
		"Atlas",
		"1A1A1A FFFFFF 2C3E50 ECF0F1 2C7BB6 D7191C FDAE61 1A9641 ABD9E9 A6611A 2C7BB6 8E44AD",
		["Liberation Serif", "Liberation Sans"],
		"Subtle Shadow",
	),
	theme(
		"Bloom",
		"3B0A2A FFFFFF 6B2150 FCE7F3 C026D3 F472B6 8B5CF6 F59E0B 10B981 0EA5E9 A21CAF 6B21A8",
		["Merriweather", "Open Sans"],
		"Glow",
	),
	theme(
		"Prism",
		"111111 FFFFFF 312E81 EEF2FF 4F46E5 06B6D4 22C55E EAB308 F97316 EC4899 4F46E5 7E22CE",
		["Open Sans", "Open Sans"],
		"Raised",
	),
];

/** The built-in theme named `name`; throws when there is none. */
export function builtIn(name: string): BuiltInTheme {
	const found = THEMES.find((each) => each.name === name);
	if (found === undefined) throw new Error(`There is no built-in theme named ${name}`);
	return found;
}

/** One of the built-in themes other than Openware and those named. */
export function otherTheme(values: Values, ...not: string[]): BuiltInTheme {
	return values.pick(THEMES.filter((each) => !["Openware", ...not].includes(each.name)));
}

/** Accent `number`, 1 to 6, of a theme's colours. */
export function accentOf(colours: ThemeColours, number: number): string {
	const accents = [colours.accent1, colours.accent2, colours.accent3];
	return [...accents, colours.accent4, colours.accent5, colours.accent6][number - 1] ?? "";
}

/** The fonts Press bundles that a theme can take, as the Font box lists them. */
export const FONTS = [
	"Inter",
	"Lato",
	"Merriweather",
	"Montserrat",
	"Noto Sans",
	"Noto Serif",
	"Open Sans",
	"Playfair Display",
	"Roboto",
	"Roboto Mono",
	"Source Sans 3",
	"Source Serif 4",
	"Carlito",
	"Caladea",
	"Liberation Sans",
	"Liberation Serif",
	"Liberation Mono",
] as const;

/** Two different bundled fonts, neither of them Inter nor one of `not`. */
export function twoFonts(values: Values, ...not: string[]): [string, string] {
	const [one = "Lato", other = "Merriweather"] = values.shuffle(
		FONTS.filter((font) => !["Inter", ...not].includes(font)),
	);
	return [one, other];
}

/** A theme nobody knows: a made-up name, twelve drawn colours and two bundled fonts. */
export function madeTheme(values: Values, taken: readonly string[] = []): Theme {
	const [heading, body] = twoFonts(values);
	return { name: word(values, taken), colours: coloursOf(() => randomHex(values)), heading, body };
}

// Documents and texts

/** A made document with some of its body paragraphs, by number, described anew, as a file to open. */
export function withParagraphs(
	made: MadeDocument,
	changed: Readonly<Record<number, ParagraphSpec>>,
): MadeDocument["file"] {
	let number = 0;
	const blocks = made.spec.blocks.map((block) => {
		if (typeof block === "object" && "rows" in block) return block;
		number += 1;
		return changed[number] ?? block;
	});
	return { name: made.file.name, bytes: writeDocx({ ...made.spec, blocks }) };
}

/** A document of two sections, the second on a new page, split before a word: the texts of its two paragraphs. */
export function twoSections(made: MadeDocument, position: number) {
	const { text } = made.paragraph(1);
	const { start } = made.word(1, position);
	const texts = [text.slice(0, start), text.slice(start)] as const;
	const blocks = [{ text: texts[0], section: {} }, texts[1]];
	return { texts, file: { name: made.file.name, bytes: writeDocx({ blocks }) } };
}

/** What a run or paragraph sets itself, its language and an unformatted mark left out: [] or ["w:pStyle"] for one without formatting of its own. */
export function ownFormatting(own: readonly string[]): string[] {
	return own.filter((name) => !["w:lang", "w:noProof", "w:rPr"].includes(name));
}

/** Expects a saved paragraph to take its whole look from its style. */
export function expectStyledAlone(paragraph: DocxParagraph): void {
	expect(ownFormatting(paragraph.own), `the paragraph properties of ${paragraph.text}`).toEqual([
		"w:pStyle",
	]);
	expect(
		paragraph.runs.flatMap((run) => ownFormatting(run.own)),
		`the text formatting of ${paragraph.text}`,
	).toEqual([]);
}

/** The font of each run of a paragraph, each once, in order. */
export function fontsAt(tool: Press, paragraph: number, where?: PressIn): string[] {
	return [...new Set(paragraphAt(tool, paragraph, where).runs.map((run) => run.font))];
}

/** The size of each run of a paragraph, each once, in order. */
export function sizesAt(tool: Press, paragraph: number): number[] {
	return [...new Set(paragraphAt(tool, paragraph).runs.map((run) => run.size))];
}

/** Expects each channel of a colour to be within `by` of another's. */
export function expectNearColour(actual: string | undefined, expected: string, by = 1): void {
	const channels = (hex: string) =>
		[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
	const [mine, theirs] = [channels(actual ?? ""), channels(expected)];
	const apart = Math.max(...mine.map((value, index) => Math.abs(value - (theirs[index] ?? 0))));
	expect(apart, `${actual}, not ${expected} within ${by}`).toBeLessThanOrEqual(by);
}

// Saved files

/** The document's defaults in styles.xml: w:sz in half-points, and w:spacing. */
export function defaultsOf(docx: Docx) {
	const defaults = find(docx.xml(docx.related(docx.main, "styles") ?? ""), "w:docDefaults");
	return {
		size: numberAt(find(defaults, "w:rPrDefault/w:rPr/w:sz"), "w:val"),
		after: numberAt(find(defaults, "w:pPrDefault/w:pPr/w:spacing"), "w:after"),
		line: numberAt(find(defaults, "w:pPrDefault/w:pPr/w:spacing"), "w:line"),
		/** w:lineRule, which is auto without one. */
		rule: find(defaults, "w:pPrDefault/w:pPr/w:spacing")?.attributes["w:lineRule"] ?? "auto",
	};
}

/** Section `section`'s own header parts by kind. */
export function headerParts(docx: Docx, section = 1): Partial<Record<HeaderKind, string>> {
	const names: Record<string, HeaderKind> = { default: "primary", first: "first", even: "even" };
	return Object.fromEntries(
		findAll(docx.sections[section - 1]?.xml, "w:headerReference").map(({ attributes }) => [
			names[attributes["w:type"] ?? "default"] ?? "primary",
			docx.related(docx.main, attributes["r:id"] ?? "") ?? "",
		]),
	);
}

/** The words of the text watermarks in a header part, v:textpath's strings, each once. */
export function watermarksIn(docx: Docx, part: string | undefined): string[] {
	if (part === undefined) return [];
	const paths = descendants(docx.xml(part), "v:textpath");
	return [...new Set(paths.flatMap(({ attributes }) => attributes.string ?? []))];
}

/** The words of the text watermarks in every header of the file, each once. */
export function everyWatermark(docx: Docx): string[] {
	const parts = docx.sections.flatMap((_, index) => Object.values(headerParts(docx, index + 1)));
	return [...new Set(parts.flatMap((part) => watermarksIn(docx, part)))];
}

/** The pictures a header part shows as VML, its v:imagedata elements. */
export function vmlImages(docx: Docx, part: string): XmlElement[] {
	return part === "" ? [] : descendants(docx.xml(part), "v:imagedata");
}

/** The picture a VML element of `part` shows, such as a v:fill or a v:imagedata: its format and pixel size. */
export function vmlPicture(docx: Docx, part: string, element: XmlElement | undefined): ImageInfo {
	return imageInfo(docx.bytes(vmlTarget(docx, part, element)));
}

/** The path of the part a VML element of `part` points at. */
export function vmlTarget(docx: Docx, part: string, element: XmlElement | undefined): string {
	const id = element?.attributes["r:id"] ?? element?.attributes["o:relid"] ?? "";
	const target = docx.relationships(part).find((each) => each.id === id)?.target;
	if (target === undefined) throw new Error(`${element?.name} in ${part} points at no picture`);
	return target;
}

/** A VML colour, such as white, #fff or #2563eb [3204], as #RRGGBB. */
export function vmlColour(written: string | undefined): string {
	const plain = (written ?? "")
		.replace(/\s*\[.*$/, "")
		.trim()
		.toLowerCase();
	const named: Record<string, string> = { white: "#ffffff", black: "#000000", red: "#ff0000" };
	const hex = named[plain] ?? plain;
	const full = /^#[0-9a-f]{3}$/.test(hex) ? hex.replace(/[0-9a-f]/g, "$&$&") : hex;
	return full.toUpperCase();
}

/** The saved pages' w:background, or undefined, and the v:background and v:fill in it. */
export function backgroundOf(docx: Docx) {
	const background = find(docx.document, "w:background");
	const [drawn] = descendants(background, "v:background");
	return { background, drawn, fill: descendants(drawn, "v:fill")[0] };
}

/** Section `section`'s w:pgBorders, or undefined. */
export function pageBorders(docx: Docx, section = 1): XmlElement | undefined {
	return find(docx.sections[section - 1]?.xml, "w:pgBorders");
}

/** The saved cover pages: the w:sdt elements of the Cover Pages gallery. */
export function coverPages(docx: Docx): XmlElement[] {
	return descendants(docx.document, "w:sdt").filter((control) =>
		findAll(control, "w:sdtPr/w:docPartObj/w:docPartGallery").some(
			(gallery) => gallery.attributes["w:val"] === "Cover Pages",
		),
	);
}

/** Whether section 1's page numbers start at 0, as w:pgNumType's w:start says. */
export function startsAtZero(docx: Docx): boolean {
	return numberAt(find(docx.sections[0]?.xml, "w:pgNumType"), "w:start") === 0;
}

/** The body paragraphs that start on a page, their page breaks and empty ones left out. */
export function textsOnPage(tool: Press, page: number): string[] {
	return textsIn(tool)
		.filter((_, index) => paragraphAt(tool, index + 1).page === page)
		.map((text) => text.replaceAll("\f", ""))
		.filter((text) => text !== "");
}

/** Whether a saved paragraph has shading that shows. */
export function isShaded(paragraph: DocxParagraph): boolean {
	const shading = paragraph.properties["w:shd"];
	const fill = shading?.attributes["w:fill"] ?? "auto";
	return shading !== undefined && isOn(shading) && fill !== "auto";
}
