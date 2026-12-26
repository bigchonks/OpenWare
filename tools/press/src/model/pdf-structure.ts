import type { CommentThread } from "./comments.ts";
import type { Drawing } from "./drawing.ts";
import type { TextLink } from "./links.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { Tag, TagDetails } from "./pdf-tags.ts";
import type { ParagraphBlock, Story, TableBlock, TableRow } from "./stories.ts";
import { tableOptions } from "./table-options.ts";
import { findChild } from "./xml.ts";

/** The deepest heading that PDF has a tag for. */
const DEEPEST_HEADING = 6;

/** The elements that a paragraph is drawn as part of. */
interface ParagraphTags {
	readonly text: Tag;
	/** That of its bullet or number, which only an item of a list has. */
	readonly label: Tag;
	/** The element that holds it, or its own where that holds only the paragraph. */
	readonly holder: Tag;
}

/** A list, or a list in an item of another, while its items are added. */
interface OpenList {
	readonly tag: Tag;
	readonly list: string;
	readonly level: number;
	item: Tag;
}

/** How many rows the cell at a column of the grid goes on over, from the row at `from`. */
function rowsOf(rows: readonly TableRow[], from: number, column: number): number {
	const goesOn = ({ cells }: TableRow) => {
		let at = 0;
		for (const { span, continues } of cells) {
			if (at === column) return continues;
			at += span;
		}
		return false;
	};
	const after = rows.slice(from + 1);
	const end = after.findIndex((row) => !goesOn(row));
	return 1 + (end < 0 ? after.length : end);
}

/** The elements of a tagged PDF that the text and objects of a document are part of. Headers and footers have none. */
export class PdfStructure {
	private readonly document: OpenDocument;
	private readonly root: Tag;
	private readonly paragraphs = new Map<ParagraphBlock, ParagraphTags>();
	private readonly links = new Map<TextLink, Tag>();
	private readonly objects = new Map<AnchoredDrawing, Tag | undefined>();
	private readonly comments = new Map<CommentThread, Tag>();

	constructor(document: OpenDocument, root: Tag) {
		this.document = document;
		this.root = root;
		this.addStory(document.body, root);
		const { footnote, endnote } = document.notes;
		for (const { story } of [...footnote, ...endnote]) this.addStory(story, root.add("Note"));
	}

	ofText(paragraph: ParagraphBlock): Tag | undefined {
		return this.paragraphs.get(paragraph)?.text;
	}

	ofLabel(paragraph: ParagraphBlock): Tag | undefined {
		return this.paragraphs.get(paragraph)?.label;
	}

	/** The element of a link, in that of its paragraph. */
	ofLink(link: TextLink): Tag | undefined {
		const known = this.links.get(link);
		const tag = known ?? this.ofText(link.paragraph)?.add("Link");
		if (tag !== undefined) this.links.set(link, tag);
		return tag;
	}

	ofComment(thread: CommentThread): Tag {
		const tag = this.comments.get(thread) ?? this.root.add("Note");
		this.comments.set(thread, tag);
		return tag;
	}

	/** The element of an object, which is added where its paragraph has got to when it is first asked for. Undefined for one that only decorates its text or the page. */
	ofObject(anchored: AnchoredDrawing): Tag | undefined {
		const known = this.objects.has(anchored);
		const tag = known ? this.objects.get(anchored) : this.addObject(anchored);
		this.objects.set(anchored, tag);
		return tag;
	}

	private addObject({ drawing, paragraph, stories }: AnchoredDrawing): Tag | undefined {
		const around = this.paragraphs.get(paragraph);
		if (around === undefined || drawing.isDecorative) return undefined;
		const told = toldObjects(drawing);
		const texts = told.flatMap(({ name }) => stories.get(name) ?? []);
		for (const story of texts.reverse()) {
			this.addStory(story, around.holder.addAfter(around.text, "Div"));
		}
		const alt = altTextOf(told);
		if (alt === "" && stories.size > 0) return undefined;
		return around.text.add("Figure", { alt: alt || drawing.name });
	}

	private addStory(story: Story, holder: Tag): void {
		let lists: OpenList[] = [];
		for (const block of story.blocks) {
			if (block.kind === "table") this.addTable(block, holder.add("Table"));
			lists = block.kind === "table" ? [] : this.addParagraph(block, holder, lists);
		}
	}

	/** Adds a paragraph, and returns the lists that the next one may go on with. */
	private addParagraph(block: ParagraphBlock, holder: Tag, lists: readonly OpenList[]): OpenList[] {
		const { look, list } = this.document.looks.paragraph(block);
		const isHeading = look.outline !== null && look.outline <= DEEPEST_HEADING;
		if (list === undefined || isHeading) {
			const text = holder.add(isHeading ? `H${look.outline}` : "P");
			this.paragraphs.set(block, { text, label: text, holder });
			return [];
		}
		const open = openLists(lists, list, holder);
		const last = open.at(-1);
		const item = last?.item ?? holder;
		const label = item.add("Lbl");
		const text = item.add("LBody");
		this.paragraphs.set(block, { text, label, holder: text });
		return open;
	}

	private addTable(table: TableBlock, tag: Tag): void {
		const { headerRow } = tableOptions(table.element);
		for (const [at, { element }] of table.rows.entries()) {
			const isRepeated = findChild(element, "w:trPr/w:tblHeader") !== undefined;
			const isHeader = isRepeated || (headerRow && at === 0);
			this.addRow(table.rows, at, { tag: tag.add("TR"), isHeader });
		}
	}

	/** Adds the cells of a row, but those that go on the ones above them. */
	private addRow(
		rows: readonly TableRow[],
		at: number,
		{ tag, isHeader }: { tag: Tag; isHeader: boolean },
	): void {
		let column = 0;
		for (const { span, continues, story } of rows[at]?.cells ?? []) {
			const start = column;
			column += span;
			if (continues) continue;
			const details: TagDetails = { columns: span, rows: rowsOf(rows, at, start) };
			const cell = isHeader
				? tag.add("TH", { ...details, scope: "Column" })
				: tag.add("TD", details);
			this.addStory(story, cell);
		}
	}
}

/** The lists that are open once an item of one is added: those around it, and its own with a new item. */
function openLists(
	before: readonly OpenList[],
	{ list, level }: { list: string; level: number },
	holder: Tag,
): OpenList[] {
	const around = before.filter((each) => each.level < level);
	const same = before.find((each) => each.level === level && each.list === list);
	const tag = same?.tag ?? (around.at(-1)?.item ?? holder).add("L");
	return [...around, { tag, list, level, item: tag.add("LI") }];
}

/** An object and those inside it, but the decorative ones with all that they hold. */
function toldObjects(drawing: Drawing): Drawing[] {
	return drawing.isDecorative ? [] : [drawing, ...drawing.children.flatMap(toldObjects)];
}

/** The alternative texts of some objects as one. */
function altTextOf(objects: readonly Drawing[]): string {
	const texts = objects.map(({ altText }) => altText);
	return texts.filter((text) => text.trim() !== "").join(", ");
}
