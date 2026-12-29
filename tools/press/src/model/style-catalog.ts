/** A colour of the theme, lighter by a tint or darker by a shade, each two hex digits as files write them. */
export interface ThemedColour {
	readonly theme: string;
	readonly tint?: string;
	readonly shade?: string;
}

/** The sides of a paragraph that a style draws lines at. */
type Side = "top" | "left" | "bottom" | "right";

/** What a built-in style sets. Lengths are points. */
export interface StyleLook {
	readonly headingFont?: boolean;
	/** The name of a font that is none of the theme's. */
	readonly font?: string;
	readonly size?: number;
	readonly bold?: boolean;
	readonly italic?: boolean;
	readonly smallCaps?: boolean;
	readonly capitals?: boolean;
	readonly underlined?: boolean;
	readonly superscript?: boolean;
	/** A colour of the theme, or six hex digits. */
	readonly colour?: ThemedColour | string;
	/** The space added between characters. */
	readonly spread?: number;
	/** The size from which pairs of characters are kerned. */
	readonly kerned?: number;
	readonly before?: number;
	readonly after?: number;
	readonly lines?: number;
	/** Its first line's indent is less than 0 when it hangs. */
	readonly indent?: {
		readonly left: number;
		readonly right?: number;
		readonly firstLine?: number;
	};
	/** Its tab stops: what w:val calls each, and its position. */
	readonly tabs?: readonly (readonly [string, number])[];
	readonly centred?: boolean;
	/** Lines beside it in its colour, their width and how far they are from its text in points. */
	readonly rules?: {
		readonly sides: readonly Side[];
		readonly width: number;
		readonly space?: number;
	};
	/** The colour of the theme behind its paragraphs. */
	readonly behind?: ThemedColour;
	/** No space between paragraphs of the style. */
	readonly joined?: boolean;
	/** Its outline level, from 0. As a heading it stays with the next paragraph; 9 is body text. */
	readonly outline?: number;
	/** The kind of list that all its paragraphs are in. */
	readonly list?: "bullets" | "numbers";
}

export interface BuiltInStyle extends StyleLook {
	readonly name: string;
	/** Its name in files where that differs. */
	readonly written?: string;
	/** A linked style is a paragraph style with a character style of the same look. */
	readonly kind: "paragraph" | "character" | "linked";
	/** The name of the style it is based on, where that is not the default one of its kind. */
	readonly basedOn?: string;
	/** The name of the style a paragraph after it gets, where that is not its own. */
	readonly next?: string;
	/** Based on no other style. */
	readonly alone?: boolean;
	/** Its place in lists of styles, the smaller first. */
	readonly priority: number;
}

/** The outline level of body text. */
export const BODY_LEVEL = 9;

const ACCENT: ThemedColour = { theme: "accent1", shade: "BF" };
const grey = (tint: string): ThemedColour => ({ theme: "text1", tint });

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
export const GALLERY_STYLES: readonly BuiltInStyle[] = [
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
		...{ before: 18, after: 18, centred: true, indent: { left: 43.2, right: 43.2 } },
		rules: { sides: ["top", "bottom"], width: 0.5 },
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

/** What most styles that are not in the gallery share. */
const PARAGRAPH = { kind: "paragraph", priority: 99 } as const;
const TWINNED = { kind: "linked", priority: 99 } as const;
const CHARACTER = { kind: "character", priority: 99 } as const;
/** Lines close together, as in notes and addresses. */
const TIGHT = { after: 0, lines: 1 } as const;

/** The left indents of the five levels of List Bullet and List Number, and of List and List Continue. */
const ITEM_INDENTS = [18, 32.15, 46.3, 60.45, 74.6];
const LIST_INDENTS = [14.15, 28.3, 42.45, 56.6, 70.75];

/** A family of five styles, the first without a number, such as List and List 2 to List 5. */
function family(
	name: string,
	indents: readonly number[],
	look: StyleLook & { readonly firstLine?: number },
): BuiltInStyle[] {
	const { firstLine, ...others } = look;
	return indents.map((left, index) => ({
		...{ ...PARAGRAPH, ...others, joined: true },
		name: index === 0 ? name : `${name} ${index + 1}`,
		indent: firstLine === undefined ? { left } : { left, firstLine },
	}));
}

const LISTS: readonly BuiltInStyle[] = [
	...family("List", LIST_INDENTS, { firstLine: -14.15 }),
	...family("List Bullet", ITEM_INDENTS, { firstLine: -18, list: "bullets" }),
	...family("List Number", ITEM_INDENTS, { firstLine: -18, list: "numbers" }),
	...family("List Continue", LIST_INDENTS, { after: 6 }),
];

const BODY_TEXTS: readonly BuiltInStyle[] = [
	{ ...TWINNED, name: "Body Text", after: 6 },
	{ ...TWINNED, name: "Body Text 2", after: 6, lines: 2 },
	{ ...TWINNED, name: "Body Text 3", size: 8, after: 6 },
	{ ...TWINNED, name: "Body Text Indent", after: 6, indent: { left: 14.15 } },
	{
		...{ ...TWINNED, name: "Body Text First Indent", basedOn: "Body Text", after: 8 },
		indent: { left: 0, firstLine: 18 },
	},
];

/** A centred and a right tab stop, for text at the middle and the right margin of an A4 page. */
const PAGE_STOPS = [
	["center", 225.65],
	["right", 451.3],
] as const;

const NOTES: readonly BuiltInStyle[] = [
	{ ...TWINNED, ...TIGHT, name: "Header", written: "header", tabs: PAGE_STOPS },
	{ ...TWINNED, ...TIGHT, name: "Footer", written: "footer", tabs: PAGE_STOPS },
	{ ...CHARACTER, name: "Page Number", written: "page number" },
	{ ...CHARACTER, name: "Line Number", written: "line number" },
	{ ...TWINNED, ...TIGHT, name: "Footnote Text", written: "footnote text", size: 10 },
	{ ...TWINNED, ...TIGHT, name: "Endnote Text", written: "endnote text", size: 10 },
	{ ...CHARACTER, name: "Footnote Reference", written: "footnote reference", superscript: true },
	{ ...CHARACTER, name: "Endnote Reference", written: "endnote reference", superscript: true },
	{ ...TWINNED, name: "Comment Text", written: "annotation text", size: 10, lines: 1 },
	{
		...{ ...TWINNED, name: "Comment Subject", written: "annotation subject", bold: true },
		...{ basedOn: "Comment Text", next: "Comment Text" },
	},
	{ ...CHARACTER, name: "Comment Reference", written: "annotation reference", size: 8 },
	{ ...TWINNED, ...TIGHT, name: "Balloon Text", size: 9 },
];

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const TABLES_OF: readonly BuiltInStyle[] = [
	...LEVELS.map((level) => ({
		...{ ...PARAGRAPH, name: `TOC ${level}`, written: `toc ${level}`, next: "Normal" },
		...{ priority: 39, after: 5 },
		...(level === 1 ? {} : { indent: { left: 12 * (level - 1) } }),
	})),
	{
		...{ ...PARAGRAPH, name: "TOC Heading", basedOn: "Heading 1", next: "Normal" },
		...{ priority: 39, size: 16, before: 12, after: 0, outline: BODY_LEVEL },
	},
	{
		...{ ...PARAGRAPH, name: "Table of Figures", written: "table of figures" },
		...{ next: "Normal", after: 0 },
	},
	{
		...{ ...PARAGRAPH, name: "Table of Authorities", written: "table of authorities" },
		...{ next: "Normal", after: 0, indent: { left: 12, firstLine: -12 } },
	},
	{
		...{ ...PARAGRAPH, name: "TOA Heading", written: "toa heading", next: "Normal" },
		...{ headingFont: true, size: 12, bold: true, before: 6 },
	},
	{ ...PARAGRAPH, name: "Bibliography", next: "Normal", priority: 37 },
	...LEVELS.map((level) => ({
		...{ ...PARAGRAPH, ...TIGHT, name: `Index ${level}`, written: `index ${level}` },
		...{ next: "Normal", indent: { left: 12 * level, firstLine: -12 } },
	})),
	{
		...{ ...PARAGRAPH, name: "Index Heading", written: "index heading", next: "Index 1" },
		...{ headingFont: true, bold: true },
	},
];

const FOR_LETTERS: readonly BuiltInStyle[] = [
	{
		...{ ...PARAGRAPH, ...TIGHT, name: "Envelope Address", written: "envelope address" },
		...{ headingFont: true, size: 12, indent: { left: 144 } },
	},
	{
		...{ ...PARAGRAPH, ...TIGHT, name: "Envelope Return", written: "envelope return" },
		...{ headingFont: true, size: 10 },
	},
	{ ...PARAGRAPH, name: "Date", next: "Normal" },
	{ ...PARAGRAPH, name: "Salutation", next: "Normal" },
	{ ...PARAGRAPH, ...TIGHT, name: "Closing", indent: { left: 212.6 } },
	{ ...PARAGRAPH, ...TIGHT, name: "Signature", indent: { left: 212.6 } },
];

const OTHERS: readonly BuiltInStyle[] = [
	{
		...{ ...PARAGRAPH, name: "Caption", written: "caption", next: "Normal", priority: 35 },
		...{ size: 9, italic: true, colour: { theme: "text2" }, after: 10, lines: 1 },
	},
	{ ...CHARACTER, name: "Hyperlink", colour: { theme: "hyperlink" }, underlined: true },
	{
		...{ ...CHARACTER, name: "Followed Hyperlink", written: "FollowedHyperlink" },
		...{ colour: { theme: "followedHyperlink" }, underlined: true },
	},
	{ ...CHARACTER, name: "Placeholder Text", colour: "666666" },
	{
		...{ ...PARAGRAPH, name: "Block Text", italic: true, colour: { theme: "accent1" } },
		indent: { left: 57.6, right: 57.6 },
		rules: { sides: ["top", "left", "bottom", "right"], width: 0.25 },
	},
	{ ...PARAGRAPH, name: "Normal Indent", indent: { left: 36 } },
	{ ...PARAGRAPH, name: "Normal (Web)" },
	{ ...TWINNED, ...TIGHT, name: "Plain Text", font: "Consolas", size: 10.5 },
];

/** The styles a document gets once it uses them. */
export const STYLES_ON_USE: readonly BuiltInStyle[] = [
	...LISTS,
	...BODY_TEXTS,
	...NOTES,
	...TABLES_OF,
	...FOR_LETTERS,
	...OTHERS,
];
