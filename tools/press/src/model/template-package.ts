import { sideLine } from "./box-elements.ts";
import { FILLED_ROUND } from "./bullet-library.ts";
import { libraryFormat } from "./bullets.ts";
import { withColumns } from "./columns.ts";
import type {
	TemplateBlock,
	TemplateContent,
	TemplateParagraph,
	TemplateTable,
} from "./document-templates.ts";
import { textRuns } from "./edit-inline.ts";
import { changeSections, endSection } from "./edit-sections.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { listProperty } from "./indents.ts";
import { tableElement } from "./insert-table.ts";
import { withBody } from "./new-document.ts";
import { addList, newLevels } from "./new-list.ts";
import { FIRST_NUMBER } from "./number-library.ts";
import { libraryNumberFormat } from "./numbers.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { NO_PROPERTIES, paragraphWith } from "./paragraph-parts.ts";
import { withTabStops } from "./paragraph-tabs.ts";
import { withProperty } from "./properties.ts";
import { textWidthOf } from "./sections.ts";
import { ensureTableStyle } from "./table-styles.ts";
import { element, type XmlElement } from "./xml.ts";

/** The style of the tables of templates. */
const TABLE_STYLE = "Grid Table 4 - Accent 1";

/** Where the text after a bold label starts, in points. */
const LABEL_STOP = { position: 72, alignment: "Left", leader: "None" } as const;

/** The line under a paragraph, its width in points. */
const LINE_BELOW = { style: "Single solid line", width: 0.5, colour: "Text 1" } as const;

const BOLD = element("w:rPr", {}, [element("w:b")]);

/** Makes the blocks of a new document from those of a template, and puts the styles and lists they need into its package. */
class TemplateWriter {
	pack: OfficePackage;
	private readonly document: OpenDocument;
	/** The w:numId of each kind of list so far. */
	private readonly lists = new Map<TemplateParagraph["list"], string>();

	constructor(document: OpenDocument) {
		this.document = document;
		this.pack = document.pack;
	}

	block(block: TemplateBlock): XmlElement {
		return block.kind === "table" ? this.table(block) : this.paragraph(block);
	}

	private paragraph(block: TemplateParagraph): XmlElement {
		const { text, label } = block;
		const labelled = label === undefined ? [] : textRuns(label, BOLD);
		const content = textRuns(label === undefined ? text : `\t${text}`, undefined);
		return paragraphWith({}, this.properties(block), [...labelled, ...content]);
	}

	private properties(block: TemplateParagraph): XmlElement {
		const { style, label, list, isCentred, hasLineBelow } = block;
		const own = [
			...(style === undefined ? [] : [element("w:pStyle", { "w:val": this.style(style) })]),
			...(list === undefined ? [] : [listProperty(this.list(list), 0)]),
			...(hasLineBelow ? [this.lineBelow()] : []),
			...(isCentred ? [element("w:jc", { "w:val": "center" })] : []),
		].reduce(withProperty, NO_PROPERTIES);
		return label === undefined ? own : withTabStops(own, { inherited: [], wanted: [LABEL_STOP] });
	}

	/** The id of a built-in style, which the document gets where it has none. */
	private style(name: string): string {
		const { pack, id } = ensureBuiltInStyle({ ...this.document, pack: this.pack }, name);
		this.pack = pack;
		return id;
	}

	private list(kind: NonNullable<TemplateParagraph["list"]>): string {
		const known = this.lists.get(kind);
		if (known !== undefined) return known;
		const format =
			kind === "bullets" ? libraryFormat(FILLED_ROUND) : libraryNumberFormat(FIRST_NUMBER);
		const { pack, list } = addList(this.pack, this.document.main, newLevels(format, new Set()));
		this.pack = pack;
		this.lists.set(kind, list);
		return list;
	}

	private lineBelow(): XmlElement {
		const line = sideLine(LINE_BELOW, this.document.looks.theme);
		return element("w:pBdr", {}, [element("w:bottom", { ...line, "w:space": 1 })]);
	}

	private table({ rows }: TemplateTable): XmlElement {
		const styled = ensureTableStyle({ ...this.document, pack: this.pack }, TABLE_STYLE);
		if (styled === undefined) throw new Error(`${TABLE_STYLE} is no built-in style`);
		this.pack = styled.pack;
		const [section] = this.document.sections;
		const size = {
			columns: rows[0]?.length ?? 0,
			rows: rows.length,
			room: section === undefined ? 0 : textWidthOf(section),
		};
		const table = { ...size, autofit: "fixed", columnWidth: "auto" } as const;
		return tableElement(table, styled.id, (row, column) =>
			paragraphWith({}, NO_PROPERTIES, textRuns(rows[row]?.[column] ?? "", undefined)),
		);
	}
}

/** The package of a document whose text is in columns from the paragraph after `after` on. */
function withColumnsAfter(
	pack: OfficePackage,
	{ after, count, spacing }: NonNullable<TemplateContent["columns"]>,
): OfficePackage {
	const parted = openDocument(endSection(openDocument(pack), after, "continuous"));
	return changeSections(parted, parted.sections.slice(-1), (setup, section) => {
		const width = (textWidthOf(section) - spacing * (count - 1)) / count;
		const columns = Array.from({ length: count }, () => ({ width, spacing }));
		return withColumns(setup, { columns, hasEqualColumns: true, hasLineBetween: false });
	});
}

/** The package of a new document with what a template holds in place of its empty paragraph. */
export function templatePackage(
	started: OfficePackage,
	{ blocks, columns }: TemplateContent,
): OfficePackage {
	const writer = new TemplateWriter(openDocument(started));
	const written = blocks.map((block) => writer.block(block));
	const pack = withBody(writer.pack, written);
	return columns === undefined ? pack : withColumnsAfter(pack, columns);
}
