import type { PressMargins } from "@openware/tool-sdk/headless";
import type { Drawing } from "./drawing.ts";
import { type Box, Flow, type LineBox, type PlacedBox, stackBoxes, stackHeight } from "./flow.ts";
import { fontVersion } from "./fonts.ts";
import type { HeaderPlace } from "./header-place.ts";
import type { NoteBoxes, NoteRule } from "./note-foot.ts";
import type { Note } from "./notes.ts";
import {
	type AnchoredDrawing,
	isBlank,
	type OpenDocument,
	type OpenSection,
} from "./open-document.ts";
import type { PageNumbers } from "./page-fields.ts";
import { Paginator, type TextPage } from "./paginate.ts";
import type { SizingPage } from "./relative-size.ts";
import { drawnMargins } from "./sections.ts";
import { sizedOnPage } from "./sized-on-page.ts";
import { type ParagraphBlock, paragraphsWithin, type Story, type TableBlock } from "./stories.ts";
import type { TableFrame } from "./table-frame.ts";
import { framedDocument, type ViewFrame } from "./view-frame.ts";

/** A line where it stands on its page, in points from the page's top-left corner. */
export interface PlacedLine {
	readonly box: LineBox;
	/** The place of its page, from 0. */
	readonly page: number;
	/** The left edge of the column its places are measured from. */
	readonly left: number;
	readonly top: number;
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
}

/** Where a table starts, on the first page that shows it. */
interface PlacedTable {
	readonly left: number;
	readonly top: number;
	readonly frame: TableFrame;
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
}

/** A text where it stands on a page. */
interface PlacedText {
	readonly lines: readonly PlacedLine[];
	readonly cells: readonly PlacedCell[];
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
	readonly margins: PressMargins;
	/** The colour of the paper, and of what is drawn on it that has none of its own. */
	readonly paper: { readonly background: string; readonly text: string };
	readonly body: PlacedText;
	/** Its endnotes and then its footnotes, and the lines above them. */
	readonly notes: readonly PlacedNote[];
	readonly rules: readonly PlacedRule[];
	readonly header: PlacedHeader;
	readonly footer: PlacedHeader;
	/** Where the room for the text starts below the header, and where it ends above the footer. */
	readonly top: number;
	readonly bottom: number;
	/** Its objects from back to front, those in line first. */
	readonly objects: readonly PlacedObject[];
}

export interface Layout {
	readonly document: OpenDocument;
	/** What the fields that tell of pages read on a page, by its place from 0. */
	numbersOn(page: number): PageNumbers;
	/** Whether hidden text and optional hyphens take the room that formatting marks show them in. */
	readonly showsMarks: boolean;
	/** What a view lays the text out in, or undefined for the pages as they print. */
	readonly frame: ViewFrame | undefined;
	readonly pages: readonly LaidPage[];
	/** The first page that shows each line of a paragraph, by the paragraph. */
	readonly lines: ReadonlyMap<ParagraphBlock, readonly PlacedLine[]>;
	readonly tables: ReadonlyMap<TableBlock, PlacedTable>;
	/** The objects not inside others, each on the first page that shows it. */
	readonly objects: readonly PlacedObject[];
	labelOf(paragraph: ParagraphBlock): string | undefined;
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
	/** Its margins as they are drawn, the mirrored ones of an even page having traded sides. */
	readonly margins: PressMargins;
	readonly body: DraftText;
	readonly notes: PlacedNote[];
	readonly rules: PlacedRule[];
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
}

function emptyText(): DraftText {
	return { lines: [], cells: [] };
}

interface Corner {
	readonly left: number;
	readonly top: number;
}

/** Places the texts and objects of a document on its pages. */
class LayoutBuilder {
	private readonly document: OpenDocument;
	private readonly showsMarks: boolean;
	private readonly frame: ViewFrame | undefined;
	private readonly flow: Flow;
	private readonly drafts: DraftPage[] = [];
	private readonly byParagraph = new Map<ParagraphBlock, PlacedLine[]>();
	private readonly byTable = new Map<TableBlock, PlacedTable>();
	private readonly byObject = new Map<AnchoredDrawing, PlacedObject>();
	private readonly anchored = new Map<ParagraphBlock, AnchoredDrawing[]>();

	constructor(document: OpenDocument, showsMarks: boolean, frame: ViewFrame | undefined) {
		this.document = document;
		this.showsMarks = showsMarks;
		this.frame = frame;
		this.flow = new Flow(document, showsMarks);
		for (const each of document.drawings) {
			const same = this.anchored.get(each.paragraph) ?? [];
			this.anchored.set(each.paragraph, [...same, each]);
		}
	}

	build(): Layout {
		const { document, showsMarks, frame, flow } = this;
		const paginated = new Paginator(document, flow, frame).pages();
		const pages = paginated.length;
		for (const page of paginated) {
			const setup = document.sections[page.section];
			if (setup === undefined) continue;
			const draft = this.addPage(setup, page, pages);
			for (const region of page.regions) this.placeRegion(region, draft);
			this.placeBodyObjects(draft);
			this.placeHeaders(draft);
		}
		return {
			numbersOn: (page) => ({ page: page + 1, pages }),
			...{ document, showsMarks, frame },
			pages: this.drafts.map((draft) => this.finishPage(draft)),
			lines: this.byParagraph,
			tables: this.byTable,
			objects: [...this.byObject.values()],
			labelOf: (paragraph) => flow.labelOf(paragraph),
		};
	}

	private addPage(section: OpenSection, { section: at, top, bottom }: TextPage, pages: number) {
		const page = this.drafts.length + 1;
		const number = at + 1;
		const kind = this.headerKind(section, number);
		const draft: DraftPage = {
			...{ section, number, top, bottom, objects: [], numbers: { page, pages } },
			margins: drawnMargins(section.margins, page, this.document.mirrorMargins),
			...{ body: emptyText(), notes: [], rules: [] },
			header: { ...emptyText(), place: { side: "header", kind, section: number } },
			footer: { ...emptyText(), place: { side: "footer", kind, section: number } },
		};
		this.drafts.push(draft);
		return draft;
	}

	private finishPage({ section, number, numbers: _, ...drawn }: DraftPage): LaidPage {
		const { width } = section;
		const objects = drawn.objects.sort((a, b) => layerOf(a) - layerOf(b));
		const height = this.frame?.isEndless ? endOf(drawn, section.height) : section.height;
		const texts = [drawn.body, ...drawn.notes, drawn.header, drawn.footer];
		const lines = texts.flatMap((text) => text.lines);
		const cells = texts.flatMap((text) => text.cells);
		return { section: number, width, height, paper: PAPER, ...drawn, lines, cells, objects };
	}

	private placeRegion(region: TextPage["regions"][number], draft: DraftPage): void {
		const { left, top, width, boxes, notes, rules } = region;
		this.placeBoxes(boxes, { ...draft.body, draft }, { left, top });
		for (const note of notes) this.placeNote(note, draft, { left, top, width });
		draft.rules.push(...rules.map((rule) => ({ ...rule, left, top: top + rule.top })));
	}

	private placeNote(
		{ note, boxes }: NoteBoxes<PlacedBox>,
		draft: DraftPage,
		{ left, top, width }: Corner & { readonly width: number },
	): void {
		const text = emptyText();
		this.placeBoxes(boxes, { ...text, draft }, { left, top });
		const start = boxes[0]?.top ?? 0;
		const last = boxes.at(-1);
		const height = last === undefined ? 0 : last.top + last.box.height - start;
		draft.notes.push({ ...text, note, left, top: top + start, width, height });
	}

	private placeBoxes(boxes: readonly PlacedBox[], target: Target, corner: Corner): void {
		for (const { box, top } of boxes) {
			const place = { left: corner.left, top: corner.top + top };
			if (box.kind === "line") this.placeLine(box, target, place);
			else this.placeRow(box, target, { ...place, left: place.left + box.frame.left });
		}
	}

	private placeLine(box: LineBox, target: Target, corner: Corner): void {
		const line: PlacedLine = { box, page: this.drafts.length - 1, ...corner };
		target.lines.push(line);
		const { block } = box;
		const lines = this.byParagraph.get(block) ?? [];
		if (!lines.some((each) => each.box.line.start === box.line.start)) lines.push(line);
		this.byParagraph.set(block, lines);
		for (const segment of box.line.segments) {
			if (segment.object?.drawing === undefined) continue;
			const anchored = this.anchored.get(block)?.find((each) => each.offset === segment.start);
			const bottom = corner.top + box.line.baseline;
			const place = { left: corner.left + segment.left, top: bottom - segment.object.height };
			if (anchored === undefined) continue;
			const { drawing } = anchored;
			this.placeObject({ anchored, drawing }, target.draft, place);
		}
	}

	private placeRow(box: Extract<Box, { kind: "row" }>, target: Target, corner: Corner): void {
		const { table, height } = box;
		const { top } = corner;
		if (!this.byTable.has(table)) this.byTable.set(table, { ...corner, frame: box.frame });
		for (const [at, { frame, boxes }] of box.cells.entries()) {
			const left = corner.left + frame.left;
			const place = { table, row: box.row + 1, column: at + 1 };
			target.cells.push({ ...place, frame, left, top, height });
			const { margins, anchor } = frame;
			const spare = height - margins.top - margins.bottom - stackHeight(boxes);
			const lower = Math.max(0, spare) * anchoredShare(anchor);
			this.placeBoxes(boxes, target, {
				left: left + margins.left,
				top: top + margins.top + lower,
			});
		}
	}

	/** Places an object on the last page, `drawing` being the object as large as it is there. */
	private placeObject(
		{ anchored, drawing }: Pick<PlacedObject, "anchored" | "drawing">,
		draft: DraftPage,
		corner: Corner,
	): void {
		const page = this.drafts.length - 1;
		const target = { ...emptyText(), draft };
		const { lines, cells } = target;
		const placed = { anchored, drawing, page, lines, cells, ...corner };
		draft.objects.push(placed);
		if (!this.byObject.has(anchored)) this.byObject.set(anchored, placed);
		this.placeTexts(placed, target);
	}

	/** Places the texts of an object and of those inside it. */
	private placeTexts(placed: PlacedObject, target: Target): void {
		const { anchored, drawing } = placed;
		const story = anchored.stories.get(drawing.name);
		const { text } = drawing;
		if (story !== undefined && text !== undefined) {
			const { insets, anchor } = text;
			const width = Math.max(1, drawing.width - insets.left - insets.right);
			const boxes = stackBoxes(this.flow.boxes(story, width, { numbers: target.draft.numbers }));
			const spare = drawing.height - insets.top - insets.bottom - stackHeight(boxes);
			const top = placed.top + insets.top + Math.max(0, spare) * anchoredShare(anchor);
			this.placeBoxes(boxes, target, { left: placed.left + insets.left, top });
			this.placeFloating(story, target.draft);
		}
		for (const child of drawing.children) {
			const corner = {
				left: placed.left + child.left - drawing.left,
				top: placed.top + child.top - drawing.top,
			};
			this.placeTexts({ ...placed, drawing: child, ...corner }, target);
		}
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
			const drawing = sizedOnPage(anchored.drawing, sizingPage(draft));
			this.placeObject({ anchored, drawing }, draft, floatingCorner(drawing, draft, line));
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
		this.placeBoxes(boxes, { ...draft[side], draft }, corner);
		this.placeFloating(story, draft);
	}

	/** Which of its section's headers and footers the next page shows. */
	private headerKind(section: OpenSection, number: number): HeaderPlace["kind"] {
		const isFirst = !this.drafts.some((each) => each.number === number);
		if (section.firstDiffers && isFirst) return "first";
		return this.document.evenDiffers && this.drafts.length % 2 === 1 ? "even" : "primary";
	}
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

/** The share of the spare height that goes above text anchored so. */
function anchoredShare(anchor: string): number {
	if (anchor === "ctr" || anchor === "center") return 0.5;
	return anchor === "b" || anchor === "bottom" ? 1 : 0;
}

/** The start and length of what one axis of a floating object is measured from. */
type Range = readonly [start: number, length: number];

function rangeAcross(from: string, page: DraftPage, line: PlacedLine | undefined): Range {
	const { margins } = page;
	const { width } = page.section;
	if (from === "page") return [0, width];
	if (from === "leftMargin" || from === "insideMargin") return [0, margins.left];
	if (from === "rightMargin" || from === "outsideMargin")
		return [width - margins.right, margins.right];
	if (from === "column" && line !== undefined)
		return [line.left, width - margins.left - margins.right];
	if (from === "character" && line !== undefined) return [line.left + line.box.line.left, 0];
	return [margins.left, width - margins.left - margins.right];
}

function rangeDown(from: string, page: DraftPage, line: PlacedLine | undefined): Range {
	const { margins } = page;
	const { height } = page.section;
	if (from === "page") return [0, height];
	if (from === "topMargin" || from === "insideMargin") return [0, margins.top];
	if (from === "bottomMargin" || from === "outsideMargin") {
		return [height - margins.bottom, margins.bottom];
	}
	if ((from === "paragraph" || from === "line") && line !== undefined) return [line.top, 0];
	return [margins.top, height - margins.top - margins.bottom];
}

function positionIn(
	[start, length]: Range,
	{ align, offset }: { align: string | undefined; offset: number },
	size: number,
): number {
	if (align === undefined) return start + offset;
	if (align === "center") return start + (length - size) / 2;
	return ["right", "bottom", "outside"].includes(align) ? start + length - size : start;
}

function floatingCorner(
	{ horizontal, vertical, width, height }: Drawing,
	page: DraftPage,
	line: PlacedLine | undefined,
): Corner {
	return {
		left: positionIn(rangeAcross(horizontal.from, page, line), horizontal, width),
		top: positionIn(rangeDown(vertical.from, page, line), vertical, height),
	};
}

/** A layout with what it was made from. */
interface KnownLayout {
	readonly version: number;
	/** The frame it was made in, written out. */
	readonly frameKey: string | undefined;
	readonly layout: Layout;
}

/** The last layout of each document on its pages, and the last one in a view's frame. */
const printed = new WeakMap<OpenDocument, KnownLayout>();
const framed = new WeakMap<OpenDocument, KnownLayout>();

/** Lays a document out with the fonts loaded now, with room for its formatting marks or without: on its pages as it prints, or in the frame of a view. */
export function layOut(document: OpenDocument, showsMarks: boolean, frame?: ViewFrame): Layout {
	const version = fontVersion();
	const layouts = frame === undefined ? printed : framed;
	const frameKey = JSON.stringify(frame);
	const known = layouts.get(document);
	const isSame = known?.version === version && known.frameKey === frameKey;
	if (isSame && known.layout.showsMarks === showsMarks) return known.layout;
	const shown = frame === undefined ? document : framedDocument(document, frame);
	const layout = { ...new LayoutBuilder(shown, showsMarks, frame).build(), document };
	layouts.set(document, { version, frameKey, layout });
	return layout;
}
