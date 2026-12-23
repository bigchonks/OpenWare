import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import { chartXml, workbook } from "../../harness/office/chart.ts";
import { escapeXml, HEAD, Package, tag } from "../../harness/office/package.ts";
import { OPENWARE, type Theme, themeXml } from "../../harness/office/theme.ts";
import { styleId, stylesXml } from "./docx-builtin.ts";
import { LISTS, numberingXml } from "./docx-lists.ts";
import { type ObjectSpec, objectXml } from "./docx-objects.ts";
import {
	commentIds,
	commentParts,
	customParts,
	notesXml,
	propertyParts,
	settingsXml,
} from "./docx-parts.ts";
import type {
	BlockSpec,
	CellSpec,
	DocSpec,
	HeaderSpec,
	InlineSpec,
	PageSpec,
	ParagraphSpec,
	RunSpec,
	TableSpec,
} from "./docx-spec.ts";
import { colourXml, DATE, ordered, ROOT, twips, w } from "./docx-xml.ts";

// Documents written from a small description, as the fixtures and the seeded documents are made:
// a theme, Press's built-in styles, and a body of paragraphs, tables and objects with lists,
// sections, headers, notes, comments and tracked changes, each in the elements Word writes.

const MAIN = "word/document.xml";
const ALIGN = {
	left: "left",
	centre: "center",
	right: "right",
	justified: "both",
	distributed: "distribute",
};
/** The order ECMA-376 gives the children of w:pPr and w:rPr. */
const PARAGRAPH_ORDER =
	"pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange".split(
		" ",
	);
const RUN_ORDER =
	"ins del rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(
		" ",
	);

const isTable = (block: BlockSpec): block is TableSpec =>
	typeof block === "object" && "rows" in block;
const isRun = (inline: InlineSpec): inline is RunSpec =>
	typeof inline === "object" && "text" in inline;

const twipsOf = (points: number | undefined) => (points === undefined ? undefined : twips(points));

function spacingXml(spacing: ParagraphSpec["spacing"]): string {
	if (spacing === undefined) return "";
	const line = spacing.line === undefined ? undefined : Math.round(spacing.line * 240);
	return w("spacing", {
		before: twipsOf(spacing.before),
		after: twipsOf(spacing.after),
		line,
		lineRule: line === undefined ? undefined : "auto",
	});
}

function indentXml(indent: ParagraphSpec["indent"]): string {
	if (indent === undefined) return "";
	const first = indent.firstLine ?? 0;
	return w("ind", {
		left: twipsOf(indent.left),
		right: twipsOf(indent.right),
		firstLine: first > 0 ? twips(first) : undefined,
		hanging: first < 0 ? twips(-first) : undefined,
	});
}

/** A document being written: its package, and what its body has asked for so far. */
class Writer {
	readonly pack = new Package("wordprocessingml");
	readonly spec: DocSpec;
	readonly theme: Theme;
	/** The lists used, by name; a list's w:numId is its place from 1. */
	readonly lists: string[] = [];
	readonly footnotes: string[] = [];
	readonly endnotes: string[] = [];
	/** The part being written, which its relationships belong to. */
	private part = MAIN;
	private drawings = 0;
	private marks = 0;
	private headers = 0;

	constructor(spec: DocSpec) {
		this.spec = spec;
		this.theme = spec.theme ?? OPENWARE;
	}

	private change(name: "ins" | "del" | "rPrChange", author: string, ...content: string[]): string {
		this.marks += 1;
		return w(name, { id: 900 + this.marks, author, date: DATE }, ...content);
	}

	// Runs

	private runProperties(run: RunSpec): string {
		const linked = run.link === undefined ? undefined : "Hyperlink";
		const style = run.style ?? linked;
		const own = [
			style === undefined ? "" : w("rStyle", { val: styleId(style) }),
			run.font === undefined ? "" : w("rFonts", { ascii: run.font, hAnsi: run.font, cs: run.font }),
			run.bold ? "<w:b/>" : "",
			run.italic ? "<w:i/>" : "",
			run.strike ? "<w:strike/>" : "",
			run.hidden ? "<w:vanish/>" : "",
			run.colour === undefined ? "" : colourXml(this.theme, run.colour),
			run.size === undefined
				? ""
				: w("sz", { val: run.size * 2 }) + w("szCs", { val: run.size * 2 }),
			run.highlight === undefined ? "" : w("highlight", { val: run.highlight }),
			run.underline === undefined ? "" : w("u", { val: run.underline }),
			...(run.properties ?? []),
		];
		const changed =
			run.formatted === undefined ? "" : this.change("rPrChange", run.formatted, "<w:rPr/>");
		const content = ordered(own, RUN_ORDER) + changed;
		return content === "" ? "" : w("rPr", {}, content);
	}

	private runXml(run: RunSpec): string {
		const name = run.deleted === undefined ? "t" : "delText";
		const pieces = run.text.split(/([\t\v\f])/).map((piece) => {
			if (piece === "\t") return "<w:tab/>";
			if (piece === "\v") return "<w:br/>";
			if (piece === "\f") return '<w:br w:type="page"/>';
			return piece === "" ? "" : w(name, { "xml:space": "preserve" }, escapeXml(piece));
		});
		const xml = w("r", {}, this.runProperties(run), ...pieces);
		const deleted = run.deleted === undefined ? xml : this.change("del", run.deleted, xml);
		const tracked =
			run.inserted === undefined ? deleted : this.change("ins", run.inserted, deleted);
		return run.link === undefined ? tracked : this.linkXml(run.link, tracked);
	}

	private linkXml(link: string, content: string): string {
		if (link.startsWith("#")) return w("hyperlink", { anchor: link.slice(1), history: 1 }, content);
		const id = this.pack.link(this.part, "hyperlink", link);
		return w("hyperlink", { "r:id": id, history: 1 }, content);
	}

	private fieldXml(field: { field: string; result: string; simple?: boolean }): string {
		const result = this.runXml({ text: field.result });
		if (field.simple) return w("fldSimple", { instr: ` ${field.field} ` }, result);
		const mark = (type: string) => w("r", {}, w("fldChar", { fldCharType: type }));
		const code = w("instrText", { "xml:space": "preserve" }, escapeXml(` ${field.field} `));
		return `${mark("begin")}${w("r", {}, code)}${mark("separate")}${result}${mark("end")}`;
	}

	private inlineXml(inline: InlineSpec): string {
		if (typeof inline === "string") return this.runXml({ text: inline });
		if (isRun(inline)) return this.runXml(inline);
		if ("field" in inline) return this.fieldXml(inline);
		if ("object" in inline) return w("r", {}, this.objectXml(inline.object));
		if ("xml" in inline) return inline.xml;
		const kind = "footnote" in inline ? "Footnote" : "Endnote";
		const notes = "footnote" in inline ? this.footnotes : this.endnotes;
		const id = notes.push("footnote" in inline ? inline.footnote : inline.endnote);
		const style = w("rPr", {}, w("rStyle", { val: `${kind}Reference` }));
		return w("r", {}, style, w(`${kind.toLowerCase()}Reference`, { id }));
	}

	/** What stands in a paragraph, with its comments' ranges and its bookmarks opened and closed round their runs. */
	private inlines(list: readonly InlineSpec[]): string {
		let [comment, bookmark]: [number | undefined, string | undefined] = [undefined, undefined];
		let xml = "";
		const move = (toComment: number | undefined, toBookmark: string | undefined) => {
			if (bookmark !== undefined && bookmark !== toBookmark)
				xml += w("bookmarkEnd", { id: this.marks });
			if (comment !== undefined && comment !== toComment) xml += this.commentMark(comment, false);
			if (toComment !== undefined && comment !== toComment)
				xml += this.commentMark(toComment, true);
			if (toBookmark !== undefined && bookmark !== toBookmark) {
				this.marks += 1;
				xml += w("bookmarkStart", { id: this.marks, name: toBookmark });
			}
			[comment, bookmark] = [toComment, toBookmark];
		};
		for (const inline of list) {
			const run = isRun(inline) ? inline : undefined;
			move(run?.comment, run?.bookmark);
			xml += this.inlineXml(inline);
		}
		move(undefined, undefined);
		return xml;
	}

	/** Where a comment and its replies begin, or where they end, with their references. */
	private commentMark(number: number, start: boolean): string {
		const ids = commentIds(this.spec.comments ?? [], number);
		if (start) return ids.map((id) => w("commentRangeStart", { id })).join("");
		const style = w("rPr", {}, w("rStyle", { val: "CommentReference" }));
		return ids
			.map((id) => w("commentRangeEnd", { id }) + w("r", {}, style, w("commentReference", { id })))
			.join("");
	}

	private objectXml(object: ObjectSpec): string {
		this.drawings += 1;
		const order = this.drawings;
		return objectXml(object, {
			order,
			media: (each) => this.media(each, order),
			blocks: (blocks) => this.blocks(blocks),
		});
	}

	private media(object: ObjectSpec, order: number): string {
		if (object.chart !== undefined) {
			const chart = `word/charts/chart${order}.xml`;
			const book = `word/embeddings/Microsoft_Excel_Worksheet${order}.xlsx`;
			this.pack.byDefault(
				"xlsx",
				"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			);
			this.pack.add(book, undefined, workbook(object.chart));
			const relation = this.pack.relate(chart, "package", book);
			const type = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
			this.pack.add(chart, type, chartXml(object.chart, relation));
			return this.pack.relate(this.part, "chart", chart);
		}
		const { name, bytes } = object.picture as HeadlessFile;
		const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
		this.pack.byDefault(extension, extension === "png" ? "image/png" : "image/jpeg");
		const path = `word/media/image${order}.${extension}`;
		this.pack.add(path, undefined, bytes);
		return this.pack.relate(this.part, "image", path);
	}

	// Blocks

	blocks(blocks: readonly BlockSpec[]): string {
		return blocks.map((block) => this.block(block)).join("");
	}

	private block(block: BlockSpec): string {
		if (typeof block === "string") return this.paragraph({ text: block });
		if (isTable(block)) return this.table(block);
		return "xml" in block ? block.xml : this.paragraph(block);
	}

	private listXml(paragraph: ParagraphSpec): string {
		if (paragraph.list === undefined) return "";
		if (!this.lists.includes(paragraph.list)) this.lists.push(paragraph.list);
		const numId = this.lists.indexOf(paragraph.list) + 1;
		return w(
			"numPr",
			{},
			w("ilvl", { val: (paragraph.level ?? 1) - 1 }),
			w("numId", { val: numId }),
		);
	}

	private paragraph(paragraph: ParagraphSpec): string {
		const listed = paragraph.list === undefined ? "Normal" : "List Paragraph";
		const style = paragraph.style ?? listed;
		const { inserted, deleted, section, align } = paragraph;
		const mark =
			(inserted === undefined ? "" : this.change("ins", inserted)) +
			(deleted === undefined ? "" : this.change("del", deleted));
		const own = [
			style === "Normal" ? "" : w("pStyle", { val: styleId(style) }),
			paragraph.pageBreakBefore ? "<w:pageBreakBefore/>" : "",
			this.listXml(paragraph),
			spacingXml(paragraph.spacing),
			indentXml(paragraph.indent),
			align === undefined ? "" : w("jc", { val: ALIGN[align] }),
			mark === "" ? "" : w("rPr", {}, mark),
			section === undefined ? "" : this.sectionXml(section),
			...(paragraph.properties ?? []),
		];
		const properties = ordered(own, PARAGRAPH_ORDER);
		const text = paragraph.text ?? "";
		const inlines = typeof text === "string" ? [text] : text;
		const content = this.inlines(inlines.filter((inline) => inline !== ""));
		return w("p", {}, properties === "" ? "" : w("pPr", {}, properties), content);
	}

	private table(table: TableSpec): string {
		const count = Math.max(
			...table.rows.map((row) => row.reduce((sum, cell) => sum + spanOf(cell), 0)),
		);
		const equal = Array.from(
			{ length: count },
			(_, index) => Math.round((9026 * (index + 1)) / count) - Math.round((9026 * index) / count),
		);
		const columns = table.columns?.map(twips) ?? equal;
		const rows = table.rows.map((row, index) => {
			let at = 0;
			const cells = row.map((cell) => {
				const width = columns.slice(at, at + spanOf(cell)).reduce((sum, each) => sum + each, 0);
				at += spanOf(cell);
				return this.cell(typeof cell === "string" ? { text: cell } : cell, width);
			});
			const header = table.repeatHeader && index === 0 ? w("trPr", {}, "<w:tblHeader/>") : "";
			return w("tr", {}, header, ...cells);
		});
		const properties = w(
			"tblPr",
			{},
			w("tblStyle", { val: styleId(table.style ?? "Table Grid") }),
			'<w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="fixed"/>',
			'<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>',
			...(table.properties ?? []),
		);
		const grid = w("tblGrid", {}, ...columns.map((width) => w("gridCol", { w: width })));
		return w("tbl", {}, properties, grid, ...rows);
	}

	private cell(cell: CellSpec, width: number): string {
		const text = cell.text ?? "";
		const merge = cell.merge === "start" ? w("vMerge", { val: "restart" }) : "<w:vMerge/>";
		return w(
			"tc",
			{},
			w(
				"tcPr",
				{},
				w("tcW", { w: width, type: "dxa" }),
				cell.span === undefined ? "" : w("gridSpan", { val: cell.span }),
				cell.merge === undefined ? "" : merge,
				...(cell.properties ?? []),
			),
			this.blocks(typeof text === "string" ? [text] : text),
		);
	}

	// Sections

	private headerReference(
		kind: "header" | "footer",
		type: string,
		content: HeaderSpec | undefined,
	) {
		if (content === undefined) return "";
		this.headers += 1;
		const path = `word/${kind}${this.headers}.xml`;
		const outer = this.part;
		this.part = path;
		const style = kind === "header" ? "Header" : "Footer";
		const blocks = this.blocks(typeof content === "string" ? [{ text: content, style }] : content);
		this.part = outer;
		const root = kind === "header" ? "w:hdr" : "w:ftr";
		this.pack.add(path, `${kind}+xml`, HEAD + tag(root, ROOT, blocks));
		return w(`${kind}Reference`, { type, "r:id": this.pack.relate(MAIN, kind, path) });
	}

	sectionXml(page: PageSpec): string {
		const { width = 595.3, height = 841.9, margins = {} } = page;
		const side = (name: keyof NonNullable<PageSpec["margins"]>, usual: number) =>
			twips(margins[name] ?? usual);
		const first = page.firstHeader !== undefined || page.firstFooter !== undefined;
		return w(
			"sectPr",
			{},
			this.headerReference("header", "even", page.evenHeader),
			this.headerReference("header", "default", page.header),
			this.headerReference("footer", "even", page.evenFooter),
			this.headerReference("footer", "default", page.footer),
			this.headerReference("header", "first", page.firstHeader),
			this.headerReference("footer", "first", page.firstFooter),
			page.start === undefined ? "" : w("type", { val: page.start }),
			w("pgSz", {
				w: twips(width),
				h: twips(height),
				orient: width > height ? "landscape" : undefined,
			}),
			w("pgMar", {
				...{ top: side("top", 72), right: side("right", 72), bottom: side("bottom", 72) },
				...{ left: side("left", 72), header: side("header", 35.4), footer: side("footer", 35.4) },
				gutter: 0,
			}),
			w("cols", { num: page.columns, space: 708 }),
			first ? "<w:titlePg/>" : "",
			...(page.properties ?? []),
		);
	}
}

const spanOf = (cell: string | CellSpec) => (typeof cell === "string" ? 1 : (cell.span ?? 1));

/** Whether a section's headers or footers differ on even pages. */
function hasEven(blocks: readonly BlockSpec[], page: PageSpec): boolean {
	const own = page.evenHeader !== undefined || page.evenFooter !== undefined;
	return (
		own ||
		blocks.some(
			(block) =>
				typeof block === "object" && "section" in block && hasEven([], block.section as PageSpec),
		)
	);
}

/** A document or template written from `spec`. */
export function writeDocx(spec: DocSpec): Uint8Array {
	const writer = new Writer(spec);
	const { pack, theme } = writer;
	const body = writer.blocks(spec.blocks) + writer.sectionXml(spec.page ?? {});
	const document = HEAD + tag("w:document", ROOT, w("body", {}, body));
	const notes = [
		["footnotes", writer.footnotes],
		["endnotes", writer.endnotes],
	] as const;
	const used = notes.map(([kind, texts]) => (texts.length === 0 ? "" : notesXml(kind, texts)));
	const comments = commentParts(spec.comments ?? []);
	pack.add(MAIN, `${spec.kind === "dotx" ? "template" : "document"}.main+xml`, document);
	const part = (name: string, type: string, content: string) => {
		pack.add(`word/${name}.xml`, type.includes("/") ? type : `${type}+xml`, content);
		pack.relate(MAIN, name === "theme/theme1" ? "theme" : name, `word/${name}.xml`);
	};
	const all = [document, ...used, ...comments.map(({ content }) => content), ...pack.texts()].join(
		"",
	);
	part("styles", "styles", stylesXml(theme, all, spec.styles));
	part(
		"settings",
		"settings",
		settingsXml(spec.settings ?? [], hasEven(spec.blocks, spec.page ?? {}), used),
	);
	part("theme/theme1", "application/vnd.openxmlformats-officedocument.theme+xml", themeXml(theme));
	notes.forEach(([kind], index) => {
		if (used[index]) part(kind, kind, used[index]);
	});
	if (writer.lists.length > 0) {
		const levels = writer.lists.map((name) => {
			const found = spec.lists?.[name] ?? LISTS[name as keyof typeof LISTS];
			if (found === undefined) throw new Error(`The document has no list named ${name}`);
			return found;
		});
		part("numbering", "numbering", numberingXml(levels));
	}
	for (const { path, type, relation, content } of comments) {
		pack.add(path, type, content);
		pack.relate(MAIN, relation, path);
	}
	customParts(pack, MAIN, spec.customXml);
	propertyParts(pack, spec);
	pack.relate("", "officeDocument", MAIN);
	return pack.bytes();
}
