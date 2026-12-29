import type { PressMargins } from "@openware/tool-sdk/headless";
import { alignEdges } from "./align-edges.ts";
import type { ColumnLine } from "./column-lines.ts";
import type { Drawing } from "./drawing.ts";
import { type DrawnObject, drawnObjects, isOutOfSight } from "./drawn-objects.ts";
import { floatingCorner } from "./float-position.ts";
import { type Box, Flow, type LineBox, type PlacedBox, stackBoxes, stackHeight } from "./flow.ts";
import { foldedBlocks, folds } from "./folding.ts";
import { fontVersion } from "./fonts.ts";
import { cellOver, gridOf } from "./grid-cells.ts";
import type { HeaderPlace } from "./header-place.ts";
import { alignedShare } from "./lines.ts";
import { mirroredBy, movedLine } from "./mirrored-line.ts";
import type { NoteBoxes, NoteRule } from "./note-foot.ts";
import type { Note } from "./notes.ts";
import { numberPages } from "./number-pages.ts";
import {
	type AnchoredDrawing,
	isBlank,
	type OpenDocument,
	type OpenSection,
} from "./open-document.ts";
import { type BorderFit, readBorderFit, readPageBorders } from "./page-borders.ts";
import type { PageNumbers } from "./page-fields.ts";
import { paginate, type TextPage } from "./paginate.ts";
import { type PlacedPageBorder, placePageBorder } from "./placed-page-border.ts";
import { type PlacedWatermark, placeWatermark } from "./placed-watermark.ts";
import type { SizingPage } from "./relative-size.ts";
import { drawnMargins } from "./sections.ts";
import { isSameRoom, type MarkRoom } from "./shown-marks.ts";
import { sizedOnPage } from "./sized-on-page.ts";
import {
	type Block,
	type ParagraphBlock,
	paragraphsWithin,
	type Story,
	type TableBlock,
	type TableCell,
} from "./stories.ts";
import { tableCorner } from "./table-corner.ts";
import type { TableFrame } from "./table-frame.ts";
import { type TextFrame, textFrame } from "./text-frame.ts";
import { pointOnPage, type Turn } from "./turn.ts";
import { framedDocument, type ViewFrame } from "./view-frame.ts";

/** A line where it stands on its page, in points from the page's top-left corner. */
export interface PlacedLine {
	readonly box: LineBox;
	/** The place of its page, from 0. */
	readonly page: number;
	/** The left edge of the column its places are measured from. */
	readonly left: number;
	readonly top: number;
	/** How it is turned from there with the rest of its text, or undefined for level text. */
	readonly turn: Turn | undefined;
}

/** A cell's frame where it stands on its page. */
export interface PlacedCell {
	readonly table: TableBlock;
	/** Its row and its place in that, from 1. */
	readonly row: number;
	readonly column: number;
	readonly frame: Extract<Box, { kind: "row" }>["cells"][number]["frame"];
	readonly left: number;
	readonly top: number;
	readonly height: number;
	/** How it is turned from there with the rest of its text. */
	readonly turn: Turn | undefined;
}

/** How high a row of a table is, and how high what its cells hold asks it to be. */
export type RowHeight = Pick<Extract<Box, { kind: "row" }>, "height" | "needed">;

/** Where a table starts, on the first page that shows it. */
interface PlacedTable {
	/** The place of that page, from 0. */
	readonly page: number;
	readonly left: number;
	readonly top: number;
	readonly frame: TableFrame;
	/** Its rows by their places in it, from 0. */
	readonly heights: ReadonlyMap<number, RowHeight>;
}

/** An object where it stands on its page. */
export interface PlacedObject {
	readonly anchored: AnchoredDrawing;
	readonly drawing: Drawing;
	readonly page: number;
	readonly left: number;
	readonly top: number;
	/** The lines and cells of its text, and of the texts of the objects in it. */
	readonly lines: readonly PlacedLine[];
	readonly cells: readonly PlacedCell[];
	/** The same lines and cells, by the text they are of. */
	readonly texts: readonly PlacedText[];
}

/** A text where it stands on a page. */
interface PlacedText {
	readonly lines: readonly PlacedLine[];
	readonly cells: readonly PlacedCell[];
}

/** An object that is to be as large as its text, on the first page that shows it. */
export interface FittedObject {
	readonly placed: PlacedObject;
	/** The object itself, which may be inside the placed one. */
	readonly drawing: Drawing;
	/** The side that follows the text, and how long that makes it, in points. */
	readonly side: "width" | "height";
	readonly length: number;
}

/** The header or footer that a page shows, which may be blank. */
interface PlacedHeader extends PlacedText {
	readonly place: HeaderPlace;
}

/** A note, or the part of one that a column of a page holds. */
export interface PlacedNote extends PlacedText {
	readonly note: Note;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The line that parts notes from the text. */
type PlacedRule = NoteRule & { readonly left: number };

/** A page with the lines and cells of its body, then those of its notes, its header and its footer. */
export interface LaidPage extends PlacedText {
	/** The number of its section, from 1. */
	readonly section: number;
	readonly width: number;
	readonly height: number;
	/** The margins that its text stands between, the gutter being part of one. */
	readonly margins: PressMargins;
	/** The same margins without the gutter. */
	readonly pageMargins: PressMargins;
	/** The colour of the paper, and of what is drawn on it that has none of its own. */
	readonly paper: { readonly background: string; readonly text: string };
	readonly body: PlacedText;
	/** The header rows of tables that go on from the page before, which show again and are no part of the text. */
	readonly repeats: PlacedText;
	/** Its endnotes and then its footnotes, and the lines above them. */
	readonly notes: readonly PlacedNote[];
	readonly rules: readonly PlacedRule[];
	readonly columnLines: readonly ColumnLine[];
	readonly header: PlacedHeader;
	readonly footer: PlacedHeader;
	/** Where the room for the text starts below the header, and where it ends above the footer. */
	readonly top: number;
	readonly bottom: number;
	/** Its objects from back to front, those in line first. */
	readonly objects: readonly PlacedObject[];
	/** The border round it, or null for one without. */
	readonly border: PlacedPageBorder | null;
	/** The watermark behind it, or null for one without. */
	readonly watermark: PlacedWatermark | null;
}

export interface Layout {
	readonly document: OpenDocument;
	/** What the fields that tell of pages read on a page, by its place from 0. */
	numbersOn(page: number): PageNumbers;
	/** The formatting marks that have room in it. */
	readonly marks: MarkRoom;
	/** What a view lays the text out in, or undefined for the pages as they print. */
	readonly frame: ViewFrame | undefined;
	/** The blocks of the body that no page shows, as they are under collapsed headings. */
	readonly folded: ReadonlySet<Block>;
	readonly pages: readonly LaidPage[];
	/** The first page that shows each line of a paragraph, by the paragraph. */
	readonly lines: ReadonlyMap<ParagraphBlock, readonly PlacedLine[]>;
	readonly tables: ReadonlyMap<TableBlock, PlacedTable>;
	/** The objects not inside others, each on the first page that shows it. */
	readonly objects: readonly PlacedObject[];
	readonly fitted: readonly FittedObject[];
	labelOf(paragraph: ParagraphBlock): string | undefined;
	/** The width that what a cell holds takes when none of its lines wraps. */
	cellWidth(cell: TableCell): number;
}

const PAPER = { background: "#FFFFFF", text: "#000000" };

/** A text while its lines are placed. */
interface DraftText {
	readonly lines: PlacedLine[];
	readonly cells: PlacedCell[];
}

/** A page while things are added to it. */
interface DraftPage {
	readonly section: OpenSection;
	readonly number: number;
	/** Whether it is the first of its section. */
	readonly isFirst: boolean;
	/** Its margins as they are drawn, the mirrored ones of an even page having traded sides. */
	readonly margins: PressMargins;
	readonly pageMargins: PressMargins;
	readonly body: DraftText;
	readonly repeats: DraftText;
	readonly notes: PlacedNote[];
	readonly rules: PlacedRule[];
	readonly columnLines: readonly ColumnLine[];
	readonly header: DraftText & PlacedHeader;
	readonly footer: DraftText & PlacedHeader;
	readonly top: number;
	readonly bottom: number;
	readonly objects: PlacedObject[];
	readonly numbers: PageNumbers;
}

/** What boxes are placed on: the text of a page, or of an object on it. */
interface Target extends DraftText {
	readonly draft: DraftPage;
	readonly turn: Turn | undefined;
}

/** An object while its texts are placed. */
interface DraftObject extends PlacedObject, DraftText {
	readonly lines: PlacedLine[];
	readonly cells: PlacedCell[];
	readonly texts: PlacedText[];
}

function emptyText(): DraftText {
	return { lines: [], cells: [] };
}

/** A text of a page itself, which is level. */
function onPage(text: DraftText, draft: DraftPage): Target {
	return { ...text, draft, turn: undefined };
}

interface Corner {
	readonly left: number;
	readonly top: number;
}

/** The room for the text of a cell, as it is before it is turned. */
type CellRoom = Pick<TextFrame, "left" | "top" | "height" | "turn">;

/** Places the texts and objects of a document on its pages. */
class LayoutBuilder {
	private readonly document: OpenDocument;
	private readonly marks: MarkRoom;
	private readonly frame: ViewFrame | undefined;
	private readonly folded: ReadonlySet<Block>;
	private readonly flow: Flow;
	private readonly drafts: DraftPage[] = [];
	private readonly byParagraph = new Map<ParagraphBlock, PlacedLine[]>();
	private readonly byTable = new Map<TableBlock, PlacedTable>();
	private readonly rowHeights = new Map<TableBlock, Map<number, RowHeight>>();
	private readonly byObject = new Map<AnchoredDrawing, PlacedObject>();
	private readonly anchored = new Map<ParagraphBlock, AnchoredDrawing[]>();
	private readonly fitted: FittedObject[] = [];
	private readonly borderFit: BorderFit;

	constructor(document: OpenDocument, marks: MarkRoom, frame: ViewFrame | undefined) {
		this.document = document;
		this.marks = marks;
		this.frame = frame;
		this.folded = foldedBlocks(document, frame?.outline?.opening);
		this.flow = new Flow(document, marks, frame === undefined, this.folded);
		this.borderFit = readBorderFit(document);
		for (const each of document.drawings) {
			const same = this.anchored.get(each.paragraph) ?? [];
			this.anchored.set(each.paragraph, [...same, each]);
		}
	}

	build(): Layout {
		const { document, marks, frame, flow, folded } = this;
		const paginated = paginate({ document, flow, frame, folded });
		const numbers = numberPages(document, flow, paginated);
		for (const [index, page] of paginated.entries()) {
			const setup = document.sections[page.section];
			if (setup === undefined) continue;
			const draft = this.addPage(setup, page, numbersAt(numbers, index));
			for (const region of page.regions) this.placeRegion(region, draft);
			this.placeBodyObjects(draft);
			this.placeHeaders(draft);
		}
		return {
			numbersOn: (page) => numbersAt(numbers, page),
			...{ document, marks, frame, folded },
			pages: this.drafts.map((draft) => this.finishPage(draft)),
			lines: this.byParagraph,
			tables: this.byTable,
			objects: [...this.byObject.values()],
			fitted: this.fitted,
			labelOf: (paragraph) => flow.labelOf(paragraph),
			cellWidth: (cell) => flow.cellWidth(cell),
		};
	}

	private addPage(
		section: OpenSection,
		{ section: at, top, bottom, columnLines }: TextPage,
		numbers: PageNumbers,
	): DraftPage {
		const number = at + 1;
		const isFirst = !this.drafts.some((each) => each.number === number);
		const kind = this.headerKind(section, isFirst, numbers);
		const draft: DraftPage = {
			...{ section, number, isFirst, top, bottom, columnLines, objects: [], numbers },
			margins: this.drawn(section.textMargins, numbers),
			pageMargins: this.drawn(section.margins, numbers),
			...{ body: emptyText(), repeats: emptyText(), notes: [], rules: [] },
			header: { ...emptyText(), place: { side: "header", kind, section: number } },
			footer: { ...emptyText(), place: { side: "footer", kind, section: number } },
		};
		this.drafts.push(draft);
		return draft;
	}

	/** Margins as a page has them. */
	private drawn(margins: PressMargins, { page }: PageNumbers): PressMargins {
		return drawnMargins(margins, page, this.document.facesPages);
	}

	private finishPage(draft: DraftPage): LaidPage {
		const { section, number, numbers: _, isFirst: __, ...drawn } = draft;
		const { width } = section;
		const { repeats } = drawn;
		const objects = drawn.objects.sort((a, b) => layerOf(a) - layerOf(b));
		const height = this.frame?.isEndless ? endOf(drawn, section.height) : section.height;
		const texts = [drawn.body, ...drawn.notes, drawn.header, drawn.footer];
		const lines = texts.flatMap((text) => text.lines);
		const cells = texts.flatMap((text) => text.cells);
		const border = this.borderOf(draft);
		const aligned = (body: PlacedText) =>
			border?.alignsEdges ? alignEdges({ ...drawn, body, width }, border.area) : body;
		const shown = { body: aligned(drawn.body), repeats: aligned(repeats) };
		const page = { section: number, width, height, paper: PAPER, ...drawn, lines, cells, objects };
		return { ...page, ...shown, border, watermark: this.watermarkOf(draft) };
	}

	/** The border round a page, which a view has no pages for. */
	private borderOf(draft: DraftPage): PlacedPageBorder | null {
		const { section, isFirst, margins, top, bottom } = draft;
		const borders = readPageBorders(section.element, this.document.looks.theme);
		if (this.frame !== undefined || borders === null) return null;
		if (borders.pages !== "all" && (borders.pages === "first") !== isFirst) return null;
		const { width, height } = section;
		const { header, footer } = { header: stretchOf(draft.header), footer: stretchOf(draft.footer) };
		const page = { width, height, margins, text: { top, bottom }, header, footer };
		return placePageBorder(borders, page, this.borderFit);
	}

	/** The watermark of the header that a page shows, which a view has no pages for. */
	private watermarkOf({ section, margins, header }: DraftPage): PlacedWatermark | null {
		const story = section.shown.header[header.place.kind];
		if (this.frame !== undefined || story === undefined || isBlank(story)) return null;
		const { width, height } = section;
		return placeWatermark(this.document.pack, story.part, { width, height, margins });
	}

	private placeRegion(region: TextPage["regions"][number], draft: DraftPage): void {
		const { left, top, width, boxes, notes, rules } = region;
		this.placeBoxes(boxes, onPage(draft.body, draft), { left, top });
		for (const note of notes) this.placeNote(note, draft, { left, top, width });
		draft.rules.push(...rules.map((rule) => ({ ...rule, left, top: top + rule.top })));
	}

	private placeNote(
		{ note, boxes }: NoteBoxes<PlacedBox>,
		draft: DraftPage,
		{ left, top, width }: Corner & { readonly width: number },
	): void {
		const text = emptyText();
		this.placeBoxes(boxes, onPage(text, draft), { left, top });
		const start = boxes[0]?.top ?? 0;
		const last = boxes.at(-1);
		const height = last === undefined ? 0 : last.top + last.box.height - start;
		draft.notes.push({ ...text, note, left, top: top + start, width, height });
	}

	private placeBoxes(boxes: readonly PlacedBox[], target: Target, corner: Corner): void {
		for (const [at, { box, top }] of boxes.entries()) {
			const place = { left: corner.left, top: corner.top + top };
			if (box.kind === "line") {
				this.placeTablesAt(box, target, place);
				this.placeLine(this.onItsSide(box, target), target, place);
			} else {
				const start = { ...place, left: place.left + box.frame.left };
				const holder = box.isRepeat ? { ...target, ...target.draft.repeats } : target;
				this.placeRow(box, holder, start, (cell) => heightBelow(boxes, at, cell));
			}
		}
	}

	/** Places the floating tables that go with the paragraph a line starts. */
	private placeTablesAt(box: LineBox, target: Target, corner: Corner): void {
		const { draft } = target;
		for (const floating of this.flow.tablesAt(box, draft.numbers)) {
			const { left, top } = tableCorner(floating, sizingPage(draft), { ...corner, box });
			const { boxes, frame } = floating;
			this.placeBoxes(boxes, target, { left: left - frame.left, top });
		}
	}

	/** A line as its page has it, where the indents of its paragraph may trade sides. A view has no facing pages. */
	private onItsSide(box: LineBox, { draft }: Target): LineBox {
		if (this.frame !== undefined) return box;
		return movedLine(box, mirroredBy(this.document.looks, box, draft.numbers.page));
	}

	private placeLine(box: LineBox, target: Target, corner: Corner): void {
		const { turn } = target;
		const line: PlacedLine = { box, page: this.drafts.length - 1, ...corner, turn };
		target.lines.push(line);
		const { block } = box;
		const lines = this.byParagraph.get(block) ?? [];
		if (!lines.some((each) => each.box.line.start === box.line.start)) lines.push(line);
		this.byParagraph.set(block, lines);
		for (const segment of box.line.segments) {
			if (segment.object?.drawing === undefined) continue;
			const anchored = this.anchored.get(block)?.find((each) => each.offset === segment.start);
			if (anchored === undefined) continue;
			const place = inlineCorner(segment.object, turn, {
				left: corner.left + segment.left,
				top: corner.top + box.line.baseline - segment.object.height,
			});
			const { drawing } = anchored;
			this.placeObject({ anchored, drawing }, target.draft, place);
		}
	}

	/** Keeps where the table of a row starts and how high the row is, as they are where they show first. The parts of a row that pages end in are as high as they are together. */
	private keepRow(box: Extract<Box, { kind: "row" }>, corner: Corner): void {
		const { table, frame, row, height, needed, part } = box;
		const heights = this.rowHeights.get(table) ?? new Map<number, RowHeight>();
		if (!this.byTable.has(table)) {
			this.byTable.set(table, { page: this.drafts.length - 1, ...corner, frame, heights });
			this.rowHeights.set(table, heights);
		}
		const above = part?.isFirst === false ? (heights.get(row)?.height ?? 0) : 0;
		if (above > 0 || !heights.has(row)) heights.set(row, { height: above + height, needed });
	}

	/** The room for the text of a cell whose corner is at a place, with the cells that go on below it. */
	private roomIn(
		{ width, margins, direction }: PlacedCell["frame"],
		{ left, top }: Corner,
		height: number,
		{ turn }: Target,
	): CellRoom {
		if (direction === "horizontal") {
			const inner = height - margins.top - margins.bottom;
			return { left: left + margins.left, top: top + margins.top, height: inner, turn };
		}
		const { x, y } = pointOnPage({ x: left + width / 2, y: top + height / 2 }, turn);
		const rotation = turn?.degrees ?? 0;
		const frame = { left: x - width / 2, top: y - height / 2, width, height, rotation };
		return textFrame(frame, { insets: margins, direction, staysUpright: false });
	}

	/** Places a row, `below` telling how high the cells are that go on below the one at a place in it. */
	private placeRow(
		box: Extract<Box, { kind: "row" }>,
		target: Target,
		corner: Corner,
		below: (cell: number) => number,
	): void {
		const { table, height } = box;
		const { top } = corner;
		if (!box.isRepeat) this.keepRow(box, corner);
		for (const [at, { frame, boxes }] of box.cells.entries()) {
			const left = corner.left + frame.left;
			const place = { table, row: box.row + 1, column: at + 1 };
			target.cells.push({ ...place, frame, left, top, height, turn: target.turn });
			const room = this.roomIn(frame, { left, top }, height + below(at), target);
			const spare = Math.max(0, room.height - stackHeight(boxes));
			this.placeBoxes(
				boxes,
				{ ...target, turn: room.turn },
				{ left: room.left, top: room.top + spare * anchoredShare(frame.anchor) },
			);
		}
	}

	/** Places an object on the last page, `drawing` being the object as large as it is there. */
	private placeObject(
		{ anchored, drawing }: Pick<PlacedObject, "anchored" | "drawing">,
		draft: DraftPage,
		corner: Corner,
	): void {
		const page = this.drafts.length - 1;
		const placed: DraftObject = { anchored, drawing, page, ...emptyText(), texts: [], ...corner };
		draft.objects.push(placed);
		if (!this.byObject.has(anchored)) this.byObject.set(anchored, placed);
		for (const object of drawnObjects(placed)) this.placeObjectText(placed, object, draft);
	}

	/** Places the text of an object, which is the placed one or inside it. */
	private placeObjectText(placed: DraftObject, object: DrawnObject, draft: DraftPage): void {
		const { drawing, frame } = object;
		const story = placed.anchored.stories.get(drawing.name);
		if (story === undefined) return;
		const room = textFrame(frame, drawing.textBody);
		const text = emptyText();
		const height = this.placeInRoom(story, room, { ...text, draft, turn: room.turn }, drawing);
		placed.lines.push(...text.lines);
		placed.cells.push(...text.cells);
		if (!isOutOfSight(object)) placed.texts.push(text);
		if (drawing.textBody.fits && this.byObject.get(placed.anchored) === placed) {
			const side = room.isSideways ? "width" : "height";
			this.fitted.push({ placed, drawing, side, length: height + room.margins });
		}
		this.placeFloating(story, draft);
	}

	/** Places a text in the room that its shape has for it, and returns how high it is. */
	private placeInRoom(
		story: Story,
		room: TextFrame,
		target: Target,
		{ textBody }: Pick<Drawing, "textBody">,
	): number {
		const inner = Math.max(1, room.width);
		const width = textBody.wraps ? inner : Math.max(inner, this.flow.textWidth(story));
		const { numbers } = target.draft;
		const boxes = stackBoxes(this.flow.boxes(story, width, { numbers }));
		const height = stackHeight(boxes);
		const spare = Math.max(0, room.height - height);
		this.placeBoxes(boxes, target, {
			left: room.left - (width - inner) * this.shareBefore(story),
			top: room.top + spare * anchoredShare(textBody.anchor),
		});
		return height;
	}

	/** The share of lines that are longer than their shape is wide that runs on past its left edge, which the first paragraph's alignment tells. */
	private shareBefore({ paragraphs: [first] }: Story): number {
		return first === undefined ? 0 : alignedShare(this.document.looks.paragraph(first).look.align);
	}

	private placeBodyObjects(draft: DraftPage): void {
		const lines = [draft.body, ...draft.notes].flatMap((text) => text.lines);
		const blocks = new Set(lines.map((line) => line.box.block));
		for (const block of blocks) {
			if (this.byParagraph.get(block)?.[0]?.page === this.drafts.length - 1) {
				this.placeAnchored(block, draft);
			}
		}
	}

	private placeFloating(story: Story, draft: DraftPage): void {
		for (const paragraph of paragraphsWithin(story)) this.placeAnchored(paragraph, draft);
	}

	/** Places the floating objects anchored in a paragraph on the page of its first line. */
	private placeAnchored(paragraph: ParagraphBlock, draft: DraftPage): void {
		for (const anchored of this.anchored.get(paragraph) ?? []) {
			if (anchored.drawing.wrapping === "in-line") continue;
			const line = this.byParagraph.get(paragraph)?.[0];
			const page = sizingPage(draft);
			const drawing = sizedOnPage(anchored.drawing, page);
			this.placeObject({ anchored, drawing }, draft, floatingCorner(drawing, page, line));
		}
	}

	private placeHeaders(draft: DraftPage): void {
		const { distance, height } = draft.section;
		this.placeHeader(draft, "header", () => distance.header);
		this.placeHeader(draft, "footer", (own) => height - distance.footer - own);
	}

	/** Places the header or footer that a page shows, `topOf` telling from its height where it starts. */
	private placeHeader(
		draft: DraftPage,
		side: HeaderPlace["side"],
		topOf: (height: number) => number,
	): void {
		const { section, margins, numbers } = draft;
		const story = section.shown[side][draft[side].place.kind];
		if (story === undefined || isBlank(story)) return;
		const room = Math.max(1, section.width - margins.left - margins.right);
		const boxes = stackBoxes(this.flow.boxes(story, room, { numbers }));
		const corner = { left: margins.left, top: topOf(stackHeight(boxes)) };
		this.placeBoxes(boxes, onPage(draft[side], draft), corner);
		this.placeFloating(story, draft);
	}

	/** Which of its section's headers and footers the next page shows. Even pages are those that show an even number. */
	private headerKind(
		section: OpenSection,
		isFirst: boolean,
		numbers: PageNumbers,
	): HeaderPlace["kind"] {
		if (section.firstDiffers && isFirst) return "first";
		return this.document.evenDiffers && numbers.number % 2 === 0 ? "even" : "primary";
	}
}

/** What the fields that tell of pages read on a page, by its place from 0. Throws when there is none. */
function numbersAt(numbers: readonly PageNumbers[], page: number): PageNumbers {
	const found = numbers[page];
	if (found === undefined) throw new Error("The document has no such page");
	return found;
}

/** From where to where the lines of a header or footer go, or undefined for one without any. */
function stretchOf({ lines }: PlacedText): { top: number; bottom: number } | undefined {
	const [first, last] = [lines[0], lines.at(-1)];
	if (first === undefined || last === undefined) return undefined;
	return { top: first.top, bottom: last.top + last.box.height };
}

/** A page as the sizes of objects that follow it are measured on it. */
function sizingPage({ section, margins, numbers }: DraftPage): SizingPage {
	const { width, height } = section;
	return { width, height, margins, isEven: numbers.page % 2 === 0 };
}

/** The height of a page that is as high as its text and objects take, and `least` at least. */
function endOf(
	{ bottom, margins, objects }: Pick<DraftPage, "bottom" | "margins" | "objects">,
	least: number,
): number {
	const ends = objects.map(({ top, drawing }) => top + drawing.height);
	return Math.max(least, bottom + margins.bottom, ...ends);
}

/** Where an object is drawn among the others: behind the text, in line, then in front by its order. */
function layerOf({ drawing }: PlacedObject): number {
	if (drawing.wrapping === "in-line") return -1;
	return drawing.wrapping === "behind" ? drawing.order - 2 ** 33 : drawing.order;
}

/** The corner of an object in a line, given as if the text were level. In turned text it stays upright, about the same middle. */
function inlineCorner(
	{ width, height }: Pick<Drawing, "width" | "height">,
	turn: Turn | undefined,
	level: Corner,
): Corner {
	if (turn === undefined) return level;
	const middle = pointOnPage({ x: level.left + width / 2, y: level.top + height / 2 }, turn);
	return { left: middle.x - width / 2, top: middle.y - height / 2 };
}

/** How high the cells are that go on below one of a row, in the rows under it among some boxes. */
function heightBelow(boxes: readonly PlacedBox[], at: number, cell: number): number {
	const first = boxes[at]?.box;
	if (first?.kind !== "row") return 0;
	const grid = gridOf(first.table);
	const column = grid[first.row]?.[cell]?.left ?? 0;
	let height = 0;
	for (let next = at + 1; next < boxes.length; next += 1) {
		const box = boxes[next]?.box;
		if (box?.kind !== "row" || box.table !== first.table) return height;
		if (!cellOver(grid, box.row, column)?.cell.continues) return height;
		height += box.height;
	}
	return height;
}

/** The share of the spare height that goes above text anchored so in a shape or a cell. */
function anchoredShare(anchor: string): number {
	if (anchor === "middle" || anchor === "center") return 0.5;
	return anchor === "bottom" ? 1 : 0;
}

/** A layout with what it was made from. */
interface KnownLayout {
	readonly version: number;
	/** The headings that were collapsed. */
	readonly folds: ReturnType<typeof folds>;
	/** The frame it was made in, written out. */
	readonly frameKey: string | undefined;
	readonly layout: Layout;
}

/** The last layout of each document on its pages, and the last one in a view's frame. */
const printed = new WeakMap<OpenDocument, KnownLayout>();
const framed = new WeakMap<OpenDocument, KnownLayout>();

/** Lays a document out with the fonts loaded now, with room for some of its formatting marks: on its pages as it prints, or in the frame of a view. */
export function layOut(document: OpenDocument, marks: MarkRoom, frame?: ViewFrame): Layout {
	const version = fontVersion();
	const layouts = frame === undefined ? printed : framed;
	const frameKey = JSON.stringify(frame);
	const known = layouts.get(document);
	const isShownSo = known !== undefined && known.frameKey === frameKey && known.folds === folds();
	const isSame = isShownSo && known.version === version;
	if (isSame && isSameRoom(known.layout.marks, marks)) return known.layout;
	const shown = frame === undefined ? document : framedDocument(document, frame);
	const layout = { ...new LayoutBuilder(shown, marks, frame).build(), document };
	layouts.set(document, { version, folds: folds(), frameKey, layout });
	return layout;
}
