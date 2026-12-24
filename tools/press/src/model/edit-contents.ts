import type { PressPlace } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { bookmarkNamed } from "./bookmarks.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { CONTENTS_GALLERY, type ContentsTable, contentsAt, contentsTables } from "./contents.ts";
import { contentsParagraphs, entryParagraph, entryStyle, withStyles } from "./contents-entries.ts";
import { splitSpans, textRuns } from "./edit-inline.ts";
import { type Change, replaceRange } from "./edit-text.ts";
import type { DocumentField } from "./fields.ts";
import { formattingMarks } from "./formatting-marks.ts";
import { type Piece, readElements, readInline } from "./inline.ts";
import { type Layout, layOut } from "./layout.ts";
import { lineAt } from "./movement.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, withPart } from "./package.ts";
import { lengthOf, paragraphAt, paragraphIn, sameWhere, storyAt, type Where } from "./places.ts";
import { cursorAt, type Selection, type Spot } from "./selection.ts";
import { type ParagraphBlock, replaceBlocks, type Story } from "./stories.ts";
import { element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What a table of contents may be inserted as, by the names the spec gives them. */
export const CONTENTS_DESIGNS = ["Automatic Table 1", "Automatic Table 2", "Manual Table"] as const;

export type ContentsDesign = (typeof CONTENTS_DESIGNS)[number];

/** The field of the automatic tables: links to the headings of levels 1 to 3. */
const AUTOMATIC_CODE = 'TOC \\o "1-3" \\h \\z \\u';

/** The levels of the entries of a manual table. */
const MANUAL_LEVELS = [1, 2, 3, 1, 2, 3];

const HEADING_STYLE = "TOC Heading";

/** The width of a column that is not laid out: that of A4 with the usual margins, in points. */
const USUAL_WIDTH = 451;

/** How often the pages are laid out again for page numbers that move headings to other pages. */
const MOST_PASSES = 4;

function headingOf(design: ContentsDesign): string {
	return design === "Automatic Table 1" ? t("contents.contents") : t("contents.table");
}

function currentLayoutOf(document: OpenDocument): Layout {
	return layOut(document, formattingMarks());
}

/** The width of the column that a place is in, in points. */
function columnWidth(document: OpenDocument, place: PressPlace): number {
	return lineAt(currentLayoutOf(document), place)?.box.columnWidth ?? USUAL_WIDTH;
}

/** What stays in the place of a table of contents, before and after it. */
interface Kept {
	readonly before: readonly XmlElement[];
	readonly after: readonly XmlElement[];
}

/** The document's package with others in place of some blocks that stand one after another in a text. */
function withBlocksReplaced(
	{ pack }: Pick<OpenDocument, "pack">,
	story: Story,
	replaced: readonly XmlElement[],
	added: readonly XmlElement[],
): OfficePackage {
	const changes = replaced.map((each, at) => [each, at === 0 ? added : []] as const);
	return withPart(pack, story.part, replaceBlocks(story, new Map(changes)));
}

/** A paragraph with other content, unless that holds no text. */
function keptParagraph({ element: whole }: ParagraphBlock, content: readonly XmlElement[]) {
	const own = findChild(whole, "w:pPr");
	if (readElements(content).text === "") return [];
	return [withChildren(whole, [...(own === undefined ? [] : [own]), ...content])];
}

/** The end of a section that a paragraph holds, in an empty one. */
function sectionEnd({ element: whole }: ParagraphBlock): XmlElement[] {
	const section = findChild(whole, "w:pPr/w:sectPr");
	return section === undefined ? [] : [element("w:p", {}, [element("w:pPr", {}, [section])])];
}

/** What the paragraphs of a field hold before and after it, and the end of a section after it. */
function aroundField({ paragraph, start, to, end }: DocumentField): Kept {
	const [before] = splitSpans(readInline(paragraph.element).spans, start);
	const [, after] = splitSpans(readInline(to.element).spans, end);
	const rest = keptParagraph(to, after);
	return {
		before: keptParagraph(paragraph, before),
		after: rest.length === 0 ? sectionEnd(to) : rest,
	};
}

/** The blocks that a table of contents is made of, and what stays once they go. */
function blocksOf({ control, paragraphs, field }: ContentsTable) {
	if (control === undefined && field !== undefined) {
		return { blocks: paragraphs.map((each) => each.element), kept: aroundField(field) };
	}
	const blocks = control === undefined ? [] : [control];
	return { blocks, kept: { before: [], after: paragraphs.flatMap(sectionEnd) } };
}

/** The content control of a table of contents. */
function contentsControl(content: readonly XmlElement[]): XmlElement {
	const kind = element("w:docPartObj", {}, [
		element("w:docPartGallery", { "w:val": CONTENTS_GALLERY }),
		element("w:docPartUnique"),
	]);
	return element("w:sdt", {}, [
		element("w:sdtPr", {}, [kind]),
		element("w:sdtContent", {}, content),
	]);
}

/** A text that typing takes the place of. */
function placeholder(text: string): XmlElement {
	return element("w:sdt", {}, [
		element("w:sdtPr", {}, [element("w:temporary"), element("w:showingPlcHdr"), element("w:text")]),
		element("w:sdtContent", {}, textRuns(text, undefined)),
	]);
}

function manualTitle(level: number): string {
	return t("contents.chapter-title", { level });
}

/** The entries of a table typed by hand, and the document with their styles. */
function manualEntries(before: OpenDocument, width: number) {
	const { document, ids } = withStyles(before, MANUAL_LEVELS.map(entryStyle));
	const paragraphs = MANUAL_LEVELS.map((level, at) =>
		entryParagraph(ids.get(entryStyle(level)), width, [
			placeholder(manualTitle(level)),
			...textRuns(`\t${at + 1}`, undefined),
		]),
	);
	return { document, paragraphs };
}

/** Where a table of contents goes in a document: the blocks it takes the place of, and what stays of them. */
interface Room {
	readonly paragraph: ParagraphBlock;
	readonly blocks: readonly XmlElement[];
	readonly kept: Kept;
}

/** A document in which a table of contents has room, and where that is in it once its paragraphs change. */
interface Site {
	readonly document: OpenDocument;
	readonly roomIn: (document: OpenDocument) => Room;
}

/** Makes room between two paragraphs at a place, which splits the one it is inside. */
function siteBetween(document: OpenDocument, place: PressPlace): Site {
	const { in: where, paragraph: number, offset } = place;
	const isAtEnd = offset > 0 && offset === lengthOf(paragraphAt(document, place));
	const isInside = offset > 0 && !isAtEnd;
	const range = { in: where, paragraph: number, start: offset, to: number, end: offset };
	const split = isInside ? openDocument(replaceRange(document, range, "\n").pack) : document;
	const at = { in: where, paragraph: isInside ? number + 1 : number, offset: 0 };
	return {
		document: split,
		roomIn: (changed) => {
			const paragraph = paragraphAt(changed, at);
			const own = [paragraph.element];
			const kept = isAtEnd ? { before: own, after: [] } : { before: [], after: own };
			return { paragraph, blocks: own, kept };
		},
	};
}

/** The room of a table of contents that another one takes the place of. */
function siteOf(document: OpenDocument, table: ContentsTable): Site {
	const index = contentsTables(document).indexOf(table);
	return {
		document,
		roomIn: (changed) => {
			const { paragraphs, ...found } = contentsTables(changed)[index] ?? table;
			const [paragraph] = paragraphs;
			if (paragraph === undefined) throw new Error("A table of contents has no paragraph");
			return { paragraph, ...blocksOf({ paragraphs, ...found }) };
		},
	};
}

/** Inserts a table of contents at a place, or in place of the one there. */
export function insertContents(
	before: OpenDocument,
	place: PressPlace,
	design: ContentsDesign,
): Change {
	const width = columnWidth(before, place);
	const there = contentsAt(before, cursorAt(place));
	const site = there === undefined ? siteBetween(before, place) : siteOf(before, there);
	const isManual = design === "Manual Table";
	const source = { code: AUTOMATIC_CODE, width, emptyText: t("contents.none") };
	const listed = isManual
		? manualEntries(site.document, width)
		: contentsParagraphs(site.document, source);
	const { document, ids } = withStyles(listed.document, [HEADING_STYLE]);
	const style = element("w:pStyle", { "w:val": ids.get(HEADING_STYLE) });
	const heading = element("w:p", {}, [
		element("w:pPr", {}, [style]),
		...textRuns(headingOf(design), undefined),
	]);
	const { paragraph, blocks, kept } = site.roomIn(document);
	const control = contentsControl([heading, ...listed.paragraphs]);
	const added = [...kept.before, control, ...kept.after];
	const written = withBlocksReplaced(document, paragraph.story, blocks, added);
	const number = paragraph.number + kept.before.length;
	const start = cursorAt({ in: place.in, paragraph: number, offset: 0 });
	const isNew = ({ paragraphs: [first] }: ContentsTable) =>
		first?.number === number && sameWhere(first.story.where, place.in);
	const pack = isManual ? written : withPageNumbers(written, isNew);
	return { pack, selection: isManual ? firstTitle(place, number + 1) : start };
}

/** The first title of a manual table, selected for typing to take its place. */
function firstTitle({ in: where }: PressPlace, paragraph: number): Selection {
	const end = manualTitle(1).length;
	return {
		kind: "text",
		in: where,
		anchor: { paragraph, offset: 0 },
		head: { paragraph, offset: end },
	};
}

/** Whether a table is one of those that a change is for, `index` being its place among the document's. */
type Choice = (table: ContentsTable, index: number) => boolean;

/** The page that a bookmark starts on, from 1, or undefined where there is none of its name. */
function pageOfMark(layout: Layout, name: string): number | undefined {
	const mark = bookmarkNamed(layout.document, name);
	const line = mark && lineAt(layout, mark.start);
	return line && line.page + 1;
}

/** The text of a paragraph's fields that read the page of a bookmark, those of one field together. */
function pageReferences({ element: whole }: ParagraphBlock) {
	const read = Map.groupBy(readInline(whole).pieces, ({ field }) => field);
	return [...read].flatMap(([field, pieces]) => {
		const [, mark] = /^\s*PAGEREF\s+(\S+)/i.exec(field?.code ?? "") ?? [];
		return mark === undefined ? [] : [{ mark, pieces }];
	});
}

/** What makes the pieces of a field's result read another text, in the formatting of the first. */
function textChanges(story: Story, pieces: readonly Piece[], text: string) {
	return pieces.map(({ element: written }, at) => {
		const own = element("w:t", { "xml:space": "preserve" }, [text]);
		return [{ element: written, story }, () => (at === 0 ? [own] : [])] as const;
	});
}

/** The changes to the page numbers of a table that are not those of the layout. */
function numberChanges(layout: Layout, { paragraphs }: ContentsTable) {
	return paragraphs.flatMap((paragraph) =>
		pageReferences(paragraph).flatMap(({ mark, pieces }) => {
			const page = String(pageOfMark(layout, mark) ?? "");
			const isSame = pieces.map(({ text }) => text).join("") === page;
			return page === "" || isSame ? [] : textChanges(paragraph.story, pieces, page);
		}),
	);
}

/** A package whose tables of contents of a choice show the pages their headings are on. */
function withPageNumbers(before: OfficePackage, isChosen: Choice): OfficePackage {
	let pack = before;
	for (let pass = 0; pass < MOST_PASSES; pass += 1) {
		const document = openDocument(pack);
		const layout = currentLayoutOf(document);
		const chosen = contentsTables(document).filter(isChosen);
		const changes = chosen.flatMap((table) => numberChanges(layout, table));
		if (changes.length === 0) return pack;
		pack = changeParagraphs(document, new Map(changes));
	}
	return pack;
}

/** Paragraphs of a text that others take the place of: the number of the first, and how many there were and are. */
interface Replaced {
	readonly in: Where;
	readonly first: number;
	readonly before: number;
	readonly after: number;
}

/** The number of a paragraph once others are replaced: that of the same line for one of those. */
function carriedNumber(number: number, { first, before, after }: Replaced): number {
	const at = number - first;
	if (at < 0) return number;
	return at >= before ? number + after - before : first + Math.min(at, after - 1);
}

/** What is selected in a document once paragraphs before it, or some of its own, are replaced. */
function carriedSelection(
	document: OpenDocument,
	selected: Selection,
	replaced: Replaced,
): Selection {
	if (selected.kind !== "text" || !sameWhere(selected.in, replaced.in)) return selected;
	const story = storyAt(document, selected.in);
	const carry = (spot: Spot): Spot => {
		const paragraph = carriedNumber(spot.paragraph, replaced);
		const length = lengthOf(paragraphIn(story, paragraph));
		return { paragraph, offset: Math.min(spot.offset, length) };
	};
	return { ...selected, anchor: carry(selected.anchor), head: carry(selected.head) };
}

/** Makes the entries of the table at `index` again from the document's headings. */
function withNewEntries({ pack, selection }: Change, index: number): Change {
	const before = openDocument(pack);
	const field = contentsTables(before)[index]?.field;
	if (field === undefined) return { pack, selection };
	const { story, number } = field.paragraph;
	const width = columnWidth(before, { in: story.where, paragraph: number, offset: 0 });
	const source = { code: field.code, width, emptyText: t("contents.none") };
	const { document, paragraphs } = contentsParagraphs(before, source);
	const marked = contentsTables(document)[index]?.field ?? field;
	const own = marked.paragraph.story;
	const listed = own.paragraphs.slice(number - 1, marked.to.number);
	const kept = aroundField(marked);
	const added = [...kept.before, ...paragraphs, ...kept.after];
	const blocks = listed.map((each) => each.element);
	const changed = withBlocksReplaced(document, own, blocks, added);
	const counts = { before: listed.length, after: added.length };
	const replaced = { in: own.where, first: number, ...counts };
	return {
		pack: changed,
		selection: carriedSelection(openDocument(changed), selection, replaced),
	};
}

/** Updates some of the tables of contents: their page numbers, and with `isWhole` the entries too. Those that are locked stay as they are. */
export function updateContents(
	document: OpenDocument,
	selected: Selection,
	{ isWhole, isChosen }: { isWhole: boolean; isChosen: Choice },
): Change {
	const updated = contentsTables(document).flatMap((table, index) =>
		isChosen(table, index) && table.field?.locked === false ? [index] : [],
	);
	const start: Change = { pack: document.pack, selection: selected };
	const listed = isWhole ? updated.reduce(withNewEntries, start) : start;
	const pack = withPageNumbers(listed.pack, (_, index) => updated.includes(index));
	return { ...listed, pack };
}

/** Whether a text needs a paragraph where its blocks from `first` to `last` go: at its end, which no table may be. */
function needsParagraph({ blocks }: Story, first: ParagraphBlock, last: ParagraphBlock): boolean {
	const isAtEnd = blocks.at(-1) === last;
	return isAtEnd && blocks[blocks.indexOf(first) - 1]?.kind !== "paragraph";
}

/** Takes a table of contents away with its heading, and puts the cursor where it was. */
export function removeContents(document: OpenDocument, table: ContentsTable): Change {
	const [first] = table.paragraphs;
	const last = table.paragraphs.at(-1);
	if (first === undefined || last === undefined) throw new Error("There is nothing to remove");
	const { blocks, kept } = blocksOf(table);
	const { story, number } = first;
	const left = [...kept.before, ...kept.after];
	const isBare = left.length === 0 && needsParagraph(story, first, last);
	const added = isBare ? [element("w:p")] : left;
	const pack = withBlocksReplaced(document, story, blocks, added);
	const { paragraphs } = storyAt(openDocument(pack), story.where);
	const next = paragraphs[number - 1];
	const above = paragraphs.at(-1);
	const place =
		next !== undefined || above === undefined
			? { paragraph: number, offset: 0 }
			: { paragraph: above.number, offset: lengthOf(above) };
	return { pack, selection: cursorAt({ in: story.where, ...place }) };
}
