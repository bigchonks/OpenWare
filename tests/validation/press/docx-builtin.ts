import { HEAD, tag } from "../../harness/office/package.ts";
import type { Theme } from "../../harness/office/theme.ts";
import { colourXml, twips, W, w } from "./docx-xml.ts";

// Press's built-in styles, as the spec's Styles pane lists them, written as word/styles.xml with
// Word's own names and ids.

interface BuiltIn {
	/** Its name as Press shows it. */
	readonly name: string;
	/** Its name in the file, when Word writes another. */
	readonly written?: string;
	readonly id?: string;
	/** linked is a paragraph style with a character style of the same look, named <name> Char. */
	readonly type: "paragraph" | "character" | "linked";
	/** Based on Normal, or for a character style on Default Paragraph Font, unless given; null for no style. */
	readonly basedOn?: string | null;
	readonly next?: string;
	/** w:uiPriority. */
	readonly priority: number;
	/** In the gallery, and so in every document's styles.xml. */
	readonly gallery?: boolean;
	readonly paragraph?: string;
	readonly text?: string;
}

const italic = "<w:i/><w:iCs/>";
const bold = "<w:b/><w:bCs/>";
const size = (points: number) => w("sz", { val: points * 2 }) + w("szCs", { val: points * 2 });
const HEADING_FONT = w("rFonts", {
	asciiTheme: "majorHAnsi",
	eastAsiaTheme: "majorEastAsia",
	hAnsiTheme: "majorHAnsi",
	cstheme: "majorBidi",
});
const KEEP = "<w:keepNext/><w:keepLines/>";
const SAME = "<w:contextualSpacing/>";
const space = (after: number, before?: number, lines?: number) =>
	w("spacing", {
		before: before === undefined ? undefined : twips(before),
		after: twips(after),
		line: lines === undefined ? undefined : Math.round(lines * 240),
		lineRule: lines === undefined ? undefined : "auto",
	});

function headings(theme: Theme): BuiltIn[] {
	const accent = colourXml(theme, "accent1", { shade: "BF" });
	const grey = (tint: string) => colourXml(theme, "text1", { tint });
	const looks: [string, number, number][] = [
		[HEADING_FONT + accent + size(20), 18, 4],
		[HEADING_FONT + accent + size(16), 8, 4],
		[HEADING_FONT + accent + size(14), 8, 4],
		[italic + accent, 4, 2],
		[accent, 4, 2],
		[italic + grey("A6"), 2, 0],
		[grey("A6"), 2, 0],
		[italic + grey("D9"), 0, 0],
		[grey("D9"), 0, 0],
	];
	return looks.map(([text, before, after], index) => ({
		name: `Heading ${index + 1}`,
		written: `heading ${index + 1}`,
		type: "linked",
		next: "Normal",
		priority: 9,
		paragraph:
			KEEP + space(after, index > 6 ? undefined : before) + w("outlineLvl", { val: index }),
		text,
	}));
}

const line = (lines: number) => ({ paragraph: space(0, undefined, lines) });
const spread = (points: number) => w("spacing", { val: twips(points) });

/** The gallery's paragraph styles after the headings. */
function gallery(theme: Theme): BuiltIn[] {
	const accent = colourXml(theme, "accent1", { shade: "BF" });
	const grey = (tint: string) => colourXml(theme, "text1", { tint });
	const border = accent.replace("<w:color w:val=", "w:color=").replace("/>", "");
	const rule = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="10" ${border}/>`;
	const centred = w("jc", { val: "center" });
	const linked = { type: "linked", next: "Normal" } as const;
	const title = HEADING_FONT + spread(-0.5) + w("kern", { val: 28 }) + size(28);
	const quoted = w("pBdr", {}, rule("top"), rule("bottom")) + space(18, 18);
	const indents = w("ind", { left: twips(43.2), right: twips(43.2) });
	return [
		{ name: "No Spacing", type: "paragraph", basedOn: null, priority: 1, ...line(1) },
		{
			...linked,
			name: "Title",
			priority: 10,
			paragraph: space(4, undefined, 1) + SAME,
			text: title,
		},
		{ ...linked, name: "Subtitle", priority: 11, text: grey("A6") + spread(0.75) + size(14) },
		{
			...{ ...linked, name: "Quote", priority: 29, text: italic + grey("BF") },
			paragraph: space(8, 8) + centred,
		},
		{
			...{ ...linked, name: "Intense Quote", priority: 30, text: italic + accent },
			paragraph: quoted + indents + centred,
		},
		{
			...{ name: "List Paragraph", type: "paragraph", priority: 34 },
			paragraph: w("ind", { left: 720 }) + SAME,
		},
	];
}

/** The gallery's character styles. */
function emphasis(theme: Theme): BuiltIn[] {
	const accent = colourXml(theme, "accent1", { shade: "BF" });
	const grey = (tint: string) => colourXml(theme, "text1", { tint });
	const caps = "<w:smallCaps/>";
	const looks: [string, number, string][] = [
		["Subtle Emphasis", 19, italic + grey("BF")],
		["Emphasis", 20, italic],
		["Intense Emphasis", 21, italic + accent],
		["Strong", 22, bold],
		["Subtle Reference", 31, caps + grey("A6")],
		["Intense Reference", 32, bold + caps + accent + spread(0.25)],
		["Book Title", 33, bold + italic + spread(0.25)],
	];
	return looks.map(([name, priority, text]) => ({ name, type: "character", priority, text }));
}

const STOPS = w(
	"tabs",
	{},
	w("tab", { val: "center", pos: 4513 }),
	w("tab", { val: "right", pos: 9026 }),
);

/** The paragraph styles a document gets once it uses them. */
function onUse(theme: Theme): BuiltIn[] {
	const next = "Normal";
	const caption = italic + colourXml(theme, "text2") + size(9);
	const header = {
		type: "linked",
		priority: 99,
		paragraph: STOPS + space(0, undefined, 1),
	} as const;
	const note = { type: "linked", priority: 99, ...line(1), text: size(10) } as const;
	const contents = Array.from({ length: 9 }, (_, index): BuiltIn => {
		const indent = index === 0 ? "" : w("ind", { left: twips(12 * index) });
		const names = { name: `TOC ${index + 1}`, written: `toc ${index + 1}` };
		return { ...names, type: "paragraph", next, priority: 39, paragraph: space(5) + indent };
	});
	return [
		{ ...header, name: "Header", written: "header" },
		{ ...header, name: "Footer", written: "footer" },
		{ ...note, name: "Footnote Text", written: "footnote text" },
		{ ...note, name: "Endnote Text", written: "endnote text" },
		{
			...note,
			name: "Comment Text",
			written: "annotation text",
			paragraph: space(8, undefined, 1),
		},
		{
			...{ name: "Caption", written: "caption", type: "paragraph", next, priority: 35 },
			...{ paragraph: space(10, undefined, 1), text: caption },
		},
		{ name: "Body Text", type: "linked", priority: 99, paragraph: space(6) },
		...contents,
		{
			...{ name: "TOC Heading", type: "paragraph", basedOn: "Heading 1", next, priority: 39 },
			...{ paragraph: space(0, 12) + w("outlineLvl", { val: 9 }), text: size(16) },
		},
		{
			...{ name: "Table of Figures", written: "table of figures", type: "paragraph", next },
			...{ priority: 99, paragraph: space(0) },
		},
	];
}

/** The character styles a document gets once it uses them. */
function marks(theme: Theme): BuiltIn[] {
	const raised = w("vertAlign", { val: "superscript" });
	const single = w("u", { val: "single" });
	const looks: [string, string, string][] = [
		["Hyperlink", "Hyperlink", colourXml(theme, "hyperlink") + single],
		["Followed Hyperlink", "FollowedHyperlink", colourXml(theme, "followedHyperlink") + single],
		["Placeholder Text", "Placeholder Text", w("color", { val: "666666" })],
		["Footnote Reference", "footnote reference", raised],
		["Endnote Reference", "endnote reference", raised],
		["Comment Reference", "annotation reference", size(8)],
	];
	return looks.map(([name, written, text]) => ({
		...{ name, written, text },
		type: "character",
		priority: 99,
	}));
}

/** The w:styleId of a style by its name, which it is without its spaces. */
export function styleId(name: string): string {
	return name.replaceAll(" ", "");
}

function styleXml(style: BuiltIn): string[] {
	const id = styleId(style.name);
	const paragraph = style.type !== "character";
	const base =
		style.basedOn === undefined ? (paragraph ? "Normal" : "Default Paragraph Font") : style.basedOn;
	const shared = (name: string, priority: number) =>
		w("uiPriority", { val: priority }) +
		(style.gallery && name === style.name ? "<w:qFormat/>" : "<w:unhideWhenUsed/>");
	const own = w(
		"style",
		{ type: paragraph ? "paragraph" : "character", styleId: id },
		w("name", { val: style.written ?? style.name }),
		base === null ? "" : w("basedOn", { val: styleId(base) }),
		style.next === undefined ? "" : w("next", { val: styleId(style.next) }),
		style.type === "linked" ? w("link", { val: `${id}Char` }) : "",
		shared(style.name, style.priority),
		style.paragraph === undefined ? "" : w("pPr", {}, style.paragraph),
		style.text === undefined ? "" : w("rPr", {}, style.text),
	);
	if (style.type !== "linked") return [own];
	const twin = w(
		"style",
		{ type: "character", customStyle: 1, styleId: `${id}Char` },
		w("name", { val: `${style.name} Char` }),
		w("basedOn", { val: "DefaultParagraphFont" }),
		w("link", { val: id }),
		w("uiPriority", { val: style.priority }),
		style.text === undefined ? "" : w("rPr", {}, style.text),
	);
	return [own, twin];
}

/** Normal and its document defaults: 12 pt body font, 8 pt after, 1.16 lines, English (United Kingdom). */
const DEFAULTS = w(
	"docDefaults",
	{},
	w(
		"rPrDefault",
		{},
		w(
			"rPr",
			{},
			w("rFonts", {
				asciiTheme: "minorHAnsi",
				eastAsiaTheme: "minorEastAsia",
				hAnsiTheme: "minorHAnsi",
				cstheme: "minorBidi",
			}),
			size(12),
			w("lang", { val: "en-GB", eastAsia: "en-US", bidi: "ar-SA" }),
		),
	),
	w("pPrDefault", {}, w("pPr", {}, w("spacing", { after: 160, line: 278, lineRule: "auto" }))),
);
const HIDDEN = '<w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/>';
const BASICS = [
	'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>',
	'<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>',
	`<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/>${HIDDEN}<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`,
	`<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/>${HIDDEN}</w:style>`,
];
const TABLE_GRID = w(
	"style",
	{ type: "table", styleId: "TableGrid" },
	'<w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/>',
	w("pPr", {}, space(0, undefined, 1)),
	w(
		"tblPr",
		{},
		w(
			"tblBorders",
			{},
			...["top", "left", "bottom", "right", "insideH", "insideV"].map((side) =>
				w(side, { val: "single", sz: 4, space: 0, color: "auto" }),
			),
		),
	),
);

/** word/styles.xml: Normal and its defaults, the gallery's styles, those `content` uses by id, and `extra`, whole w:style elements. */
export function stylesXml(theme: Theme, content: string, extra: readonly string[] = []): string {
	const used = new Set(
		[...content.matchAll(/<w:(?:pStyle|rStyle) w:val="([^"]+)"/g)].map(([, id]) => id),
	);
	const shown = [...headings(theme), ...gallery(theme), ...emphasis(theme)];
	const inGallery = shown.map((style) => ({ ...style, gallery: true }));
	const wanted = [...inGallery, ...onUse(theme), ...marks(theme)].filter(
		(style) =>
			style.gallery || used.has(styleId(style.name)) || used.has(`${styleId(style.name)}Char`),
	);
	return (
		HEAD +
		tag(
			"w:styles",
			{ "xmlns:w": W.w },
			DEFAULTS,
			...BASICS,
			...wanted.flatMap(styleXml),
			content.includes('<w:tblStyle w:val="TableGrid"/>') ? TABLE_GRID : "",
			...extra,
		)
	);
}
