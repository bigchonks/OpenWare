import type { PressMargins } from "@openware/tool-sdk/headless";
import type { Drawing } from "./drawing.ts";
import { type Box, Flow, type LineBox, type PlacedBox, stackBoxes, stackHeight } from "./flow.ts";
import { fontVersion } from "./fonts.ts";
import type { AnchoredDrawing, OpenDocument, OpenSection } from "./open-document.ts";
import { Paginator } from "./paginate.ts";
import { drawnMargins } from "./sections.ts";
import { type ParagraphBlock, paragraphsWithin, type Story, type TableBlock } from "./stories.ts";
import type { TableFrame } from "./table-frame.ts";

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

export interface LaidPage {
	/** The number of its section, from 1. */
	readonly section: number;
	readonly width: number;
	readonly height: number;
	readonly margins: PressMargins;
	/** The colour of the paper, and of what is drawn on it that has none of its own. */
	readonly paper: { readonly background: string; readonly text: string };
	/** The lines of its text, its tables' among them, then those of its header and footer. */
	readonly lines: readonly PlacedLine[];
	readonly cells: readonly PlacedCell[];
	/** Its objects from back to front, those in line first. */
	readonly objects: readonly PlacedObject[];
	/** How many of the lines are the body's. */
	readonly bodyLines: number;
}

export interface Layout {
	readonly document: OpenDocument;
	/** Whether hidden text and optional hyphens take the room that formatting marks show them in. */
	readonly showsMarks: boolean;
	readonly pages: readonly LaidPage[];
	/** The first page that shows each line of a paragraph, by the paragraph. */
	readonly lines: ReadonlyMap<ParagraphBlock, readonly PlacedLine[]>;
	readonly tables: ReadonlyMap<TableBlock, PlacedTable>;
	/** The objects not inside others, each on the first page that shows it. */
	readonly objects: readonly PlacedObject[];
	labelOf(paragraph: ParagraphBlock): string | undefined;
}

const PAPER = { background: "#FFFFFF", text: "#000000" };

/** A page while things are added to it. */
interface DraftPage {
	readonly section: OpenSection;
	readonly number: number;
	/** Its margins as they are drawn, the mirrored ones of an even page having traded sides. */
	readonly margins: PressMargins;
	readonly lines: PlacedLine[];
	readonly cells: PlacedCell[];
	readonly objects: PlacedObject[];
	bodyLines: number;
}

/** What boxes are placed on: a page, or an object on it. */
interface Target {
	readonly lines: PlacedLine[];
	readonly cells: PlacedCell[];
	readonly draft: DraftPage;
}

interface Corner {
	readonly left: number;
	readonly top: number;
}

/** Places the texts and objects of a document on its pages. */
class LayoutBuilder {
	private readonly document: OpenDocument;
	private readonly showsMarks: boolean;
	private readonly flow: Flow;
	private readonly drafts: DraftPage[] = [];
	private readonly byParagraph = new Map<ParagraphBlock, PlacedLine[]>();
	private readonly byTable = new Map<TableBlock, PlacedTable>();
	private readonly byObject = new Map<AnchoredDrawing, PlacedObject>();
	private readonly anchored = new Map<ParagraphBlock, AnchoredDrawing[]>();

	constructor(document: OpenDocument, showsMarks: boolean) {
		this.document = document;
		this.showsMarks = showsMarks;
		this.flow = new Flow(document, showsMarks);
		for (const each of document.drawings) {
			const same = this.anchored.get(each.paragraph) ?? [];
			this.anchored.set(each.paragraph, [...same, each]);
		}
	}

	build(): Layout {
		const { document, showsMarks, flow } = this;
		const paginator = new Paginator(document, flow);
		for (const { section, regions } of paginator.pages()) {
			const setup = document.sections[section];
			if (setup === undefined) continue;
			const draft = this.addPage(setup, section + 1);
			for (const { left, top, boxes } of regions) {
				this.placeBoxes(boxes, { ...draft, draft }, { left, top });
			}
			draft.bodyLines = draft.lines.length;
			this.placeBodyObjects(draft);
			this.placeHeaders(draft);
		}
		return {
			document,
			showsMarks,
			pages: this.drafts.map((draft) => this.finishPage(draft)),
			lines: this.byParagraph,
			tables: this.byTable,
			objects: [...this.byObject.values()],
			labelOf: (paragraph) => flow.labelOf(paragraph),
		};
	}

	private addPage(section: OpenSection, number: number): DraftPage {
		const page = this.drafts.length + 1;
		const margins = drawnMargins(section.margins, page, this.document.mirrorMargins);
		const draft = { section, number, margins, lines: [], cells: [], objects: [], bodyLines: 0 };
		this.drafts.push(draft);
		return draft;
	}

	private finishPage({ section, number, ...drawn }: DraftPage): LaidPage {
		const { width, height } = section;
		const objects = drawn.objects.sort((a, b) => layerOf(a) - layerOf(b));
		return { section: number, width, height, paper: PAPER, ...drawn, objects };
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
		if (!lines.some((each) => each.box.line === box.line)) lines.push(line);
		this.byParagraph.set(block, lines);
		for (const segment of box.line.segments) {
			if (segment.object?.drawing === undefined) continue;
			const anchored = this.anchored.get(block)?.find((each) => each.offset === segment.start);
			const bottom = corner.top + box.line.baseline;
			const place = { left: corner.left + segment.left, top: bottom - segment.object.height };
			if (anchored !== undefined) this.placeObject(anchored, target.draft, place);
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

	private placeObject(anchored: AnchoredDrawing, draft: DraftPage, corner: Corner): void {
		const page = this.drafts.length - 1;
		const target = { lines: [], cells: [], draft };
		const { lines, cells } = target;
		const placed = { anchored, drawing: anchored.drawing, page, lines, cells, ...corner };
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
			const boxes = stackBoxes(this.flow.boxes(story, width));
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
		const blocks = new Set(draft.lines.map((line) => line.box.block));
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
			this.placeObject(anchored, draft, floatingCorner(anchored.drawing, draft, line));
		}
	}

	private placeHeaders(draft: DraftPage): void {
		const { section, margins } = draft;
		const { distance, height, width } = section;
		const kind = this.headerKind(draft);
		const room = Math.max(1, width - margins.left - margins.right);
		const header = section.shown.header[kind];
		if (header !== undefined) {
			const boxes = stackBoxes(this.flow.boxes(header, room));
			this.placeBoxes(boxes, { ...draft, draft }, { left: margins.left, top: distance.header });
			this.placeFloating(header, draft);
		}
		const footer = section.shown.footer[kind];
		if (footer !== undefined) {
			const boxes = stackBoxes(this.flow.boxes(footer, room));
			const top = height - distance.footer - stackHeight(boxes);
			this.placeBoxes(boxes, { ...draft, draft }, { left: margins.left, top });
			this.placeFloating(footer, draft);
		}
	}

	private headerKind({ section, number }: DraftPage): "primary" | "first" | "even" {
		const isFirst = this.drafts.filter((each) => each.number === number).length === 1;
		if (section.firstDiffers && isFirst) return "first";
		const { even } = section.shown.header;
		const differs = even !== undefined || section.shown.footer.even !== undefined;
		return differs && this.drafts.length % 2 === 0 ? "even" : "primary";
	}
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

const layouts = new WeakMap<OpenDocument, { version: number; layout: Layout }>();

/** Lays a document out on its pages with the fonts loaded now, with room for its formatting marks or as it prints. */
export function layOut(document: OpenDocument, showsMarks: boolean): Layout {
	const version = fontVersion();
	const known = layouts.get(document);
	if (known?.version === version && known.layout.showsMarks === showsMarks) return known.layout;
	const layout = new LayoutBuilder(document, showsMarks).build();
	layouts.set(document, { version, layout });
	return layout;
}
