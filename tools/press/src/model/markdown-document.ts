import { FILLED_ROUND } from "./bullet-library.ts";
import { libraryFormat } from "./bullets.ts";
import { textRuns } from "./edit-inline.ts";
import { LINK_STYLE, linkAttributes } from "./edit-links.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { listProperty, withIndent } from "./indents.ts";
import { tableElement } from "./insert-table.ts";
import { readLinkTarget } from "./link-target.ts";
import {
	type MarkdownAlign,
	type MarkdownBlock,
	type MarkdownList,
	type MarkdownParagraph,
	type MarkdownTable,
	type MarkdownText,
	readMarkdown,
} from "./markdown-blocks.ts";
import { type MarkdownLink, type MarkdownSpan, readSpans } from "./markdown-spans.ts";
import { addList, newLevel } from "./new-list.ts";
import { FIRST_NUMBER } from "./number-library.ts";
import { libraryNumberFormat } from "./numbers.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { NO_PROPERTIES, paragraphWith } from "./paragraph-parts.ts";
import { withProperty } from "./properties.ts";
import { withTableGrid } from "./table-grid-style.ts";
import { element, type XmlElement } from "./xml.ts";

/** How many levels a list has. */
const LEVELS = 9;
/** How far in each level of a list has its text, in points. */
const LEVEL_STEP = 36;

/** The font of code. */
const CODE_FONT = "Courier New";

/** A line across the column under an empty paragraph. */
const RULE_BORDER = { "w:val": "single", "w:sz": 6, "w:space": 1, "w:color": "auto" };

/** A list of the document, which holds a list of the Markdown and those in its items that fit. */
interface ListTree {
	/** The Markdown list whose bullets or numbers each level has. */
	readonly levels: Map<number, MarkdownList>;
	/** Its w:numId. */
	id: string;
}

/** The w:lvl of a list's level, as the Markdown list on it has its items start. */
function levelElement(at: number, { isNumbered, start }: MarkdownList): XmlElement {
	const format = isNumbered ? libraryNumberFormat(FIRST_NUMBER) : libraryFormat(FILLED_ROUND);
	const level = at === 0 ? newLevel(at, format.labelAt(at)) : format.lowerLevel(at);
	return withProperty(level, element("w:start", { "w:val": start }));
}

/** The Markdown lists in the order of their items. */
function listsIn(blocks: readonly MarkdownBlock[]): Set<MarkdownList> {
	const items = blocks.map((block) => (block.kind === "paragraph" ? block.item : undefined));
	return new Set(items.filter((item) => item !== undefined));
}

/** The lists of the document that hold the Markdown ones: one in an item is a level of the list around it, unless that has other labels there. */
function listTrees(blocks: readonly MarkdownBlock[]): Map<MarkdownList, ListTree> {
	const trees = new Map<MarkdownList, ListTree>();
	for (const list of listsIn(blocks)) {
		const around = list.parent && trees.get(list.parent);
		const there = around?.levels.get(list.level);
		const fits =
			there === undefined || (there.isNumbered === list.isNumbered && there.start === list.start);
		const tree = around !== undefined && fits ? around : { levels: new Map(), id: "" };
		if (there === undefined || !fits) tree.levels.set(list.level, list);
		trees.set(list, tree);
	}
	return trees;
}

/** Where a link of the Markdown leads. */
function targetOf({ address, title }: MarkdownLink) {
	return readLinkTarget({ target: address, tooltip: title });
}

/** The style that a paragraph has by its name, or undefined for Normal. */
function styleOf({ heading, depth, isQuoted }: MarkdownParagraph): string | undefined {
	if (heading > 0) return `Heading ${heading}`;
	if (depth > 0) return "List Paragraph";
	return isQuoted ? "Quote" : undefined;
}

/** Makes the blocks of a document from those of a Markdown text, and puts what they need into its package. */
class BlockWriter {
	pack: OfficePackage;
	private readonly document: OpenDocument;
	private readonly markdown: MarkdownText;
	private readonly styles = new Map<string, string>();
	private readonly trees: Map<MarkdownList, ListTree>;

	constructor(document: OpenDocument, markdown: MarkdownText) {
		this.document = document;
		this.markdown = markdown;
		this.pack = document.pack;
		this.trees = listTrees(markdown.blocks);
		for (const tree of new Set(this.trees.values())) this.addTree(tree);
	}

	/** The document's blocks. A table has a paragraph after it, which parts it from the next one. */
	write(): XmlElement[] {
		const { blocks } = this.markdown;
		const written = blocks.flatMap((block, at) => {
			const next = blocks[at + 1];
			const needsEnd = block.kind === "table" && (next === undefined || next.kind === "table");
			return [this.block(block), ...(needsEnd ? [element("w:p")] : [])];
		});
		return written.length === 0 ? [element("w:p")] : written;
	}

	private addTree(tree: ListTree): void {
		const [first] = tree.levels.values();
		if (first === undefined) return;
		const levels = Array.from({ length: LEVELS }, (_, at) =>
			levelElement(at, tree.levels.get(at) ?? { ...first, start: 1 }),
		);
		const { pack, list } = addList(this.pack, this.document.main, levels);
		this.pack = pack;
		tree.id = list;
	}

	private block(block: MarkdownBlock): XmlElement {
		if (block.kind === "table") return this.table(block);
		if (block.kind === "paragraph") return this.paragraph(block);
		const line = element("w:pBdr", {}, [element("w:bottom", RULE_BORDER)]);
		return paragraphWith({}, withProperty(NO_PROPERTIES, line), []);
	}

	private paragraph(block: MarkdownParagraph): XmlElement {
		const { source, isCode } = block;
		const content = isCode ? codeRuns(source) : this.content(source);
		return paragraphWith({}, this.properties(block), content);
	}

	private properties(block: MarkdownParagraph): XmlElement {
		const { item, depth } = block;
		const style = styleOf(block);
		const tree = item && this.trees.get(item);
		const styled = style === undefined ? [] : [element("w:pStyle", { "w:val": this.style(style) })];
		const listed = item && tree ? [listProperty(tree.id, item.level)] : [];
		const own = [...styled, ...listed].reduce(withProperty, NO_PROPERTIES);
		return depth > 0 && item === undefined ? withIndent(own, { left: LEVEL_STEP * depth }) : own;
	}

	/** The id of a built-in style, which the document gets where it has none. */
	private style(name: string): string {
		const known = this.styles.get(name);
		if (known !== undefined) return known;
		const { pack, id } = ensureBuiltInStyle({ ...this.document, pack: this.pack }, name);
		this.pack = pack;
		this.styles.set(name, id);
		return id;
	}

	/** What a paragraph holds: runs, and links around those they are on. */
	private content(source: string): XmlElement[] {
		const spans = readSpans(source, this.markdown.references);
		const content: XmlElement[] = [];
		for (let at = 0; at < spans.length; ) {
			const link = spans[at]?.link;
			let end = at + 1;
			while (end < spans.length && spans[end]?.link === link) end += 1;
			const runs = spans.slice(at, end).flatMap((span) => this.runs(span));
			if (link === undefined) content.push(...runs);
			else content.push(this.link(link, runs));
			at = end;
		}
		return content;
	}

	private runs({ text, bold, italic, strike, code, link }: MarkdownSpan): XmlElement[] {
		const looks = [
			...(link === undefined ? [] : [element("w:rStyle", { "w:val": this.style(LINK_STYLE) })]),
			...(code ? [codeFont()] : []),
			...(bold ? [element("w:b")] : []),
			...(italic ? [element("w:i")] : []),
			...(strike ? [element("w:strike")] : []),
		];
		return textRuns(text, looks.length === 0 ? undefined : element("w:rPr", {}, looks));
	}

	private link(link: MarkdownLink, runs: readonly XmlElement[]): XmlElement {
		const { pack, attributes } = linkAttributes(this.pack, this.document.main, targetOf(link));
		this.pack = pack;
		return element("w:hyperlink", attributes, runs);
	}

	private table({ aligns, rows }: MarkdownTable): XmlElement {
		const { pack, id } = withTableGrid({ ...this.document, pack: this.pack });
		this.pack = pack;
		const [section] = this.document.sections;
		const { left = 0, right = 0 } = section?.margins ?? {};
		const size = {
			columns: aligns.length,
			rows: rows.length,
			room: (section?.width ?? 0) - left - right,
		};
		return tableElement({ ...size, autofit: "contents", columnWidth: "auto" }, id, (row, column) =>
			this.cell(rows[row]?.[column] ?? "", aligns[column]),
		);
	}

	private cell(source: string, align: MarkdownAlign): XmlElement {
		const aligned = align === undefined ? [] : [element("w:jc", { "w:val": align })];
		return paragraphWith({}, element("w:pPr", {}, aligned), this.content(source));
	}
}

function codeFont(): XmlElement {
	return element("w:rFonts", { "w:ascii": CODE_FONT, "w:hAnsi": CODE_FONT, "w:cs": CODE_FONT });
}

/** Code as one paragraph with a line for each of its own. */
function codeRuns(source: string): XmlElement[] {
	return textRuns(source.replaceAll("\n", "\v"), element("w:rPr", {}, [codeFont()]));
}

/** The blocks that a Markdown text has in a document, whose package gets the styles, lists and links they need. */
export function markdownBlocks(
	document: OpenDocument,
	text: string,
): { readonly pack: OfficePackage; readonly blocks: readonly XmlElement[] } {
	const writer = new BlockWriter(document, readMarkdown(text));
	const blocks = writer.write();
	return { pack: writer.pack, blocks };
}
