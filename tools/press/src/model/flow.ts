import { readCellDirection } from "./cell-direction.ts";
import { fittedLine } from "./fit-line.ts";
import { fontVersion } from "./fonts.ts";
import { bottomRow, gridOf } from "./grid-cells.ts";
import {
	type BrokenParagraph,
	breakLines,
	type InlineObject,
	type Label,
	type LabelSource,
	type Line,
	type LineSource,
	longestWord,
	needsMarkRoom,
} from "./lines.ts";
import type { LookedPiece, Looks, ParagraphData } from "./looks.ts";
import { type Note, type Notes, noteAround } from "./notes.ts";
import type { OpenDocument } from "./open-document.ts";
import { type PageNumbers, pageFieldText } from "./page-fields.ts";
import { type LineFrame, type ParagraphFrame, reachOf, sharesFrame } from "./paragraph-frame.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { objectAround } from "./places.ts";
import { isOn, propertiesOf } from "./properties.ts";
import { drawnFromRight, turnedSource } from "./right-to-left.ts";
import { type MarkRoom, NO_MARKS } from "./shown-marks.ts";
import {
	type Block,
	type ParagraphBlock,
	paragraphsWithin,
	type Story,
	type TableBlock,
	type TableCell,
} from "./stories.ts";
import { type FloatingTable, floatingTables } from "./table-float.ts";
import { type CellFrame, readTableFrame, type TableFrame } from "./table-frame.ts";
import { childElements, findChild, textInside, type XmlElement } from "./xml.ts";

/** One line of a paragraph, or one row of a table, as it stands in a column. */
export type Box = LineBox | RowBox;

interface BoxPlace {
	/** The space before it, left out at the top of a page unless something starts the page there. */
	readonly before: number;
	/** The room above it that objects leave none for text in, below the space before it. */
	readonly skip: number;
	readonly height: number;
	readonly after: number;
	/** Whether a page may end after it. */
	readonly keepsNext: boolean;
}

export interface LineBox extends BoxPlace {
	readonly kind: "line";
	readonly block: ParagraphBlock;
	readonly line: Line;
	/** The bullet or number before a paragraph's first line. */
	readonly label: Label | undefined;
	readonly startsPage: boolean;
	/** The width of the column it is in. */
	readonly columnWidth: number;
	/** The borders and shading drawn round it: its paragraph's, the top and bottom ones only at the ends of that. */
	readonly frame: LineFrame | undefined;
	/** Where the bars of its paragraph's tab stops stand, from the column's left edge. */
	readonly bars: readonly number[];
}

/** What a text is laid out in. */
interface Surroundings {
	/** How many tables are around it. */
	readonly depth?: number;
	/** What the fields that tell of pages read there, left out where they read as the file has them. */
	readonly numbers?: PageNumbers | undefined;
	/** Whether each line of its own paragraphs fills the column. */
	readonly fitsText?: boolean;
}

export interface RowBox extends BoxPlace {
	readonly kind: "row";
	readonly table: TableBlock;
	/** Its place in the table, from 0. */
	readonly row: number;
	readonly frame: TableFrame;
	readonly cells: readonly CellBox[];
	/** The height that what its cells hold takes, whatever height it has. */
	readonly needed: number;
	/** The rows that show again above it where it is the first on a page. */
	readonly headers: readonly RowBox[];
	/** Whether it is one of those, and not the row itself. */
	readonly isRepeat: boolean;
	/** The whole row that it is a part of, and whether it is the first part, or undefined for a whole one. */
	readonly part: { readonly of: RowBox; readonly isFirst: boolean } | undefined;
}

/** A cell with what stands in it. Lengths are points from the table's left edge and the row's top, and for turned text from the corner where that starts. */
export interface CellBox {
	readonly frame: CellFrame;
	readonly boxes: readonly PlacedBox[];
}

/** A box where it stands, from the top of what holds it. */
export interface PlacedBox {
	readonly box: Box;
	readonly top: number;
}

/** A table that text goes round, with its rows under one another. */
export interface FloatingRows extends FloatingTable {
	readonly frame: TableFrame;
	readonly boxes: readonly PlacedBox[];
	readonly height: number;
}

interface Broken extends BrokenParagraph {
	readonly key: string;
}

/** The blocks next to one, and what they are all laid out in. */
interface Beside extends Surroundings {
	readonly before: Block | undefined;
	readonly after: Block | undefined;
}

/** What is around some lines of a paragraph. */
interface ParagraphEnds {
	readonly block: ParagraphBlock;
	/** The width of the column they are in. */
	readonly width: number;
	readonly before: number;
	readonly after: number;
	readonly frame: LineFrame | undefined;
}

/** Tables deeper in one another than this are not laid out. */
const MOST_NESTED = 8;

/** How many ways of breaking a paragraph are kept: those of its page and of the view that is shown. */
const MOST_BROKEN = 2;

/** The last ways that each paragraph was broken, the newest first. */
const broken = new WeakMap<ParagraphData, readonly Broken[]>();

/** A width at which no line wraps. */
const UNWRAPPED = 1e6;

/** A width of each paragraph, with the fonts of a version. */
type KnownWidths = WeakMap<ParagraphData, { readonly version: number; readonly width: number }>;

/** The width of each paragraph's longest line when none wraps, and of its longest word. */
const unwrapped: KnownWidths = new WeakMap();
const unbroken: KnownWidths = new WeakMap();

/** A width of a paragraph, measured anew only once other fonts are loaded. */
function knownWidth(known: KnownWidths, data: ParagraphData, measure: () => number): number {
	const version = fontVersion();
	const found = known.get(data);
	if (found?.version === version) return found.width;
	const width = measure();
	known.set(data, { version, width });
	return width;
}

/** Whether a paragraph's line stays on the page of the one after it: the last with the next paragraph, those beside a drop cap with each other, and without widows no line alone. */
function keepsNext(look: ParagraphLook, at: number, last: number, { beside }: Line): boolean {
	if (at === last) return look.keepNext;
	if (beside > 1) return true;
	return look.keepLines || (look.widowControl && (at === 0 || at === last - 1));
}

/** The height that a drop cap goes on for below the last line of its paragraph. */
function capBelow({ beside, height }: Line): number {
	return Math.max(0, beside - 1) * height;
}

/** Where the text of a paragraph stands between its left and right edge in a column, whichever of its lines goes out furthest. */
function frameEnds({ indent, direction }: ParagraphLook, width: number) {
	const { left, right, firstLine } = indent;
	const hung = Math.min(0, firstLine);
	return direction === "right-to-left"
		? { start: left, end: width - right - hung }
		: { start: left + hung, end: width - right };
}

/** A cell with turned text. */
interface TurnedCell {
	readonly cell: TableCell;
	readonly frame: CellFrame;
	/** Its row, from 0, and its place in that. */
	readonly row: number;
	readonly at: number;
	/** The last row that it goes on in. */
	readonly last: number;
}

/** How high a row is, and how high what its cells hold asks it to be. */
interface RowSize {
	readonly height: number;
	readonly needed: number;
}

/** The height of rows together, from one up to another. */
function heightOver(sizes: readonly RowSize[], from: number, to: number): number {
	return sizes.slice(from, to).reduce((total, { height }) => total + height, 0);
}

/** The height that a cell takes for what it holds. */
function filledHeight({ frame: { margins }, boxes }: CellBox): number {
	return stackHeight(boxes) + margins.top + margins.bottom;
}

/** Whether the text of a cell, a w:tc, is turned. */
function isTurned(cell: XmlElement): boolean {
	return readCellDirection(cell) !== "horizontal";
}

/** A paragraph in lines that end only where it has breaks, each narrowed or spread to fill the column. */
function fitLines(source: LineSource): BrokenParagraph {
	const { data, width } = source;
	const { look } = data;
	const free = { ...data, look: { ...look, align: "left" as const } };
	const { lines, label } = breakLines({ ...source, data: free, width: UNWRAPPED });
	const end = width - look.indent.right;
	return { label, lines: lines.map((line) => fittedLine(line, end)) };
}

/** A paragraph in lines as they are drawn, `breaks` being what breaks one that runs from left to right. */
function drawnLines(source: LineSource, breaks: typeof breakLines): BrokenParagraph {
	if (source.data.look.direction === "left-to-right") return breaks(source);
	return drawnFromRight(breaks(turnedSource(source)), source);
}

/** Breaks the texts of a document into lines and rows. */
export class Flow {
	private readonly looks: Looks;
	private readonly defaultTab: number;
	private readonly decimalSymbol: string;
	private readonly marks: MarkRoom;
	private readonly labels = new Map<ParagraphBlock, LabelSource>();
	private readonly notes: Notes;
	/** What the marks of notes in the body read. */
	private readonly noteMarks: ReadonlyMap<XmlElement, string>;
	/** The footnotes whose marks are in a paragraph. */
	private readonly footnotes: ReadonlyMap<ParagraphBlock, readonly Note[]>;
	/** The tables that ask for text round them, by the paragraph each is anchored to. */
	private readonly anchoredTables: ReadonlyMap<ParagraphBlock, readonly FloatingTable[]>;
	private readonly floatingOnes: ReadonlySet<TableBlock>;
	private readonly folded: ReadonlySet<Block>;
	/** Whether each of those met so far floats, which one higher than a page does not. */
	private readonly afloat = new Map<TableBlock, boolean>();
	private readonly pageHeight: number;
	/** The least height that a page has between its margins, which turned text goes on in a line for. */
	private readonly textHeight: number;
	/** The width that the lines of each turned text take beside each other. */
	private readonly acrossLines = new Map<Story, number>();

	/** `floats` tells whether tables that ask for text round them stand apart from it, rather than in line, and `folded` which blocks of the body are hidden. */
	constructor(
		document: OpenDocument,
		marks: MarkRoom,
		floats: boolean,
		folded: ReadonlySet<Block>,
	) {
		this.folded = folded;
		this.looks = document.looks;
		this.defaultTab = document.defaultTab;
		this.decimalSymbol = document.decimalSymbol;
		this.marks = marks;
		this.notes = document.notes;
		const { footnote, endnote } = document.notes;
		this.noteMarks = new Map([...footnote, ...endnote].map((note) => [note.reference, note.mark]));
		this.footnotes = Map.groupBy(footnote, ({ paragraph }) => paragraph);
		const level = document.stories.filter(({ where }) => objectAround(where) === undefined);
		this.anchoredTables = floatingTables(floats ? level : []);
		const tables = [...this.anchoredTables.values()].flat();
		this.floatingOnes = new Set(tables.map(({ table }) => table));
		this.pageHeight = Math.min(...document.sections.map(({ height }) => height));
		this.textHeight = Math.min(
			...document.sections.map(({ height, margins }) => height - margins.top - margins.bottom),
		);
		const next = this.looks.lists.counter();
		for (const paragraph of document.before ?? []) this.count(paragraph, next);
		for (const story of document.stories) {
			for (const paragraph of paragraphsWithin(story)) this.count(paragraph, next);
		}
	}

	/** Whether text goes round any table. */
	get hasFloatingTables(): boolean {
		return this.anchoredTables.size > 0;
	}

	/** Whether a table stands apart from the text around it. */
	private isAfloat(table: TableBlock, width: number, around: Surroundings = {}): boolean {
		if (!this.floatingOnes.has(table)) return false;
		const known = this.afloat.get(table);
		if (known !== undefined) return known;
		const height = stackHeight(stackBoxes(this.rowBoxes(table, width, around)));
		const isAfloat = height <= this.pageHeight;
		this.afloat.set(table, isAfloat);
		return isAfloat;
	}

	/** The floating tables that go with the paragraph a line starts, as wide as its column lets them be. */
	tablesAt({ block, line, columnWidth }: LineBox, numbers?: PageNumbers): FloatingRows[] {
		if (line.start > 0) return [];
		const anchored = this.anchoredTables.get(block) ?? [];
		return anchored
			.filter(({ table }) => !this.folded.has(table) && this.isAfloat(table, columnWidth))
			.map((floating) => {
				const boxes = stackBoxes(this.rowBoxes(floating.table, columnWidth, { numbers }));
				const frame = this.frameOf(floating.table, columnWidth);
				return { ...floating, frame, boxes, height: stackHeight(boxes) };
			});
	}

	/** The label of a paragraph's bullet or number, or undefined for one in no list. */
	labelOf(paragraph: ParagraphBlock): string | undefined {
		return this.labels.get(paragraph)?.text;
	}

	private count(paragraph: ParagraphBlock, next: ReturnType<Looks["lists"]["counter"]>): void {
		const { list } = this.looks.paragraph(paragraph);
		if (list === undefined) return;
		const { align = "left", suffix = "tab", picture } = this.looks.lists.levelAt(list) ?? {};
		this.labels.set(paragraph, { text: next(list).label, align, suffix, picture });
	}

	/** What the mark of a note reads, in the text or at the start of the note, or undefined for a piece that is none. */
	private noteMark({ element }: LookedPiece, { where }: Story): string | undefined {
		switch (element.name) {
			case "w:footnoteReference":
			case "w:endnoteReference":
				return this.noteMarks.get(element) ?? "";
			case "w:footnoteRef":
			case "w:endnoteRef":
				return noteAround(this.notes, where)?.mark ?? "";
			default:
				return undefined;
		}
	}

	/** The footnotes whose marks a line or a row holds, in the order of the text. */
	footnotesOf(box: Box): readonly Note[] {
		if (this.footnotes.size === 0) return [];
		if (box.kind === "row") {
			if (box.isRepeat) return [];
			return box.cells.flatMap(({ boxes }) => boxes.flatMap((each) => this.footnotesOf(each.box)));
		}
		const { start, end } = box.line;
		const notes = this.footnotes.get(box.block) ?? [];
		const own = notes.filter(({ offset }) => start <= offset && offset < end);
		return start > 0 ? own : [...this.tableNotesBefore(box.block), ...own];
	}

	/** The footnotes whose marks the floating tables that go with a paragraph hold. */
	private tableNotesBefore(paragraph: ParagraphBlock): Note[] {
		const tables = (this.anchoredTables.get(paragraph) ?? []).map(({ table }) => table);
		return tables
			.filter((table) => this.afloat.get(table) === true)
			.flatMap((table) => paragraphsWithin({ ...table.story, blocks: [table] }))
			.flatMap((inside) => this.footnotes.get(inside) ?? []);
	}

	/** The object that a piece which counts as one character stands for. */
	private objectOf(piece: LookedPiece, part: string): InlineObject {
		const { element, look } = piece;
		const drawing = element.name === "w:drawing" ? this.looks.drawing(element, part) : undefined;
		if (drawing !== undefined) {
			return { width: drawing.width, height: drawing.height, drawing, text: "" };
		}
		const text = mathText(element);
		return { width: text.length * look.size * 0.5, height: look.size, drawing: undefined, text };
	}

	/** What a paragraph is broken into lines with, and the key that tells it from others. */
	private sourceOf(
		block: ParagraphBlock,
		width: number,
		numbers?: PageNumbers,
	): { source: LineSource; key: string } {
		const { defaultTab, decimalSymbol } = this;
		const data = this.looks.paragraph(block);
		const label = this.labels.get(block);
		const isLast = block.story.blocks.at(-1) === block;
		const fieldText = (piece: LookedPiece) =>
			this.noteMark(piece, block.story) ?? pageFieldText(piece, numbers);
		const results = data.pieces.map((piece) => fieldText(piece) ?? "").join(" ");
		const marks = data.pieces.some(needsMarkRoom) ? this.marks : NO_MARKS;
		const key = `${fontVersion()} ${width} ${defaultTab} ${decimalSymbol} ${label?.text} ${isLast} ${marks.hidden} ${marks.hyphens} ${results.trim()}`;
		const object = (piece: LookedPiece) => this.objectOf(piece, block.story.part);
		const stops = { defaultTab, decimalSymbol };
		const source = { data, width, ...stops, label, isLast, marks, object, fieldText };
		return { source, key };
	}

	private breakParagraph(
		block: ParagraphBlock,
		width: number,
		{ numbers, fitsText = false }: Surroundings = {},
	): BrokenParagraph {
		const { source, key: own } = this.sourceOf(block, width, numbers);
		const { data } = source;
		const key = `${own} ${fitsText}`;
		const kept = broken.get(data) ?? [];
		const known = kept.find((each) => each.key === key);
		if (known !== undefined) return known;
		const lines = { ...drawnLines(source, fitsText ? fitLines : breakLines), key };
		broken.set(data, [lines, ...kept].slice(0, MOST_BROKEN));
		return lines;
	}

	private paragraphBoxes(block: ParagraphBlock, beside: Beside, width: number): LineBox[] {
		const broken = this.breakParagraph(block, width, beside);
		const spacing = this.spacingOf(block, beside);
		const frame = this.frameAround(block, beside, { ...spacing, width });
		return this.lineBoxes(broken, {
			...{ block, width, frame },
			before: spacing.before + reachOf(frame?.top),
			after: spacing.after + reachOf(frame?.bottom),
		});
	}

	/** Some lines of a paragraph once they are broken anew in the room that objects leave, or as they are where none are near, in a column `width` wide. The rest of the paragraph has been placed before them. */
	linesAround(
		lines: readonly LineBox[],
		room: LineSource["room"] | undefined,
		width = lines[0]?.columnWidth ?? 0,
	): LineBox[] {
		const [first, last] = [lines[0], lines.at(-1)];
		if (first === undefined || last === undefined) return [];
		const { block, before, frame: top } = first;
		const from = first.line.start;
		const { source } = this.sourceOf(block, width);
		const isWhole = from === 0 && room === undefined;
		const broken = isWhole
			? this.breakParagraph(block, width)
			: drawnLines(
					{
						...{ ...source, from },
						...(from > 0 && { beside: first.line.beside }),
						...(room && { room }),
					},
					breakLines,
				);
		const frame = top &&
			last.frame && {
				...{ ...last.frame, top: top.top, above: top.above },
				end: last.frame.end + width - last.columnWidth,
			};
		return this.lineBoxes(broken, {
			...{ block, width, frame, before },
			after: last.after - capBelow(last.line),
		});
	}

	/** Lines and rows as they are in a column `width` wide. A table that has started before them goes on as wide as it did. */
	boxesIn(boxes: readonly Box[], width: number): Box[] {
		const blocks = Map.groupBy(boxes, blockOf).values();
		return [...blocks].flatMap((own): Box[] => {
			const [first] = own;
			if (first === undefined || own.every((box) => widthOf(box) === width)) return own;
			if (first.kind === "line") return this.linesAround(own.filter(isLine), undefined, width);
			return startsTable(first) ? this.rowBoxes(first.table, width, {}) : own;
		});
	}

	/** The boxes of lines that end a paragraph, all of it where they start it. */
	private lineBoxes(
		{ lines, label }: BrokenParagraph,
		{ block, width, before, after, frame }: ParagraphEnds,
	): LineBox[] {
		const { look } = this.looks.paragraph(block);
		const isFromRight = look.direction === "right-to-left";
		const bars = look.tabs
			.filter(({ kind }) => kind === "bar")
			.map(({ position }) => (isFromRight ? width - position : position));
		const last = lines.length - 1;
		const placed = lines[0]?.start === 0 ? 0 : 1;
		return lines.map((line, at) => ({
			...{ kind: "line", block, line, skip: line.skip },
			label: at === 0 ? label : undefined,
			before: at === 0 ? before : 0,
			height: line.height,
			after: at === last ? after + capBelow(line) : 0,
			keepsNext: keepsNext(look, at + placed, last + placed, line),
			startsPage: at + placed === 0 && look.pageBreakBefore,
			columnWidth: width,
			bars,
			frame: frame && {
				...frame,
				...(at === 0 ? {} : { top: null, above: 0 }),
				...(at === last ? {} : { bottom: null, below: 0 }),
			},
		}));
	}

	/** What is drawn round a paragraph in a column `width` wide, which goes on without a line to a neighbour that has the same. */
	private frameAround(
		block: ParagraphBlock,
		beside: Beside,
		{ before, after, width }: { before: number; after: number; width: number },
	): LineFrame | undefined {
		const { frame, look } = this.looks.paragraph(block);
		if (frame === undefined) return undefined;
		const { start, end } = frameEnds(look, width);
		const shares = (other: Block | undefined) => {
			if (other?.kind !== "paragraph") return false;
			const beyond = this.looks.paragraph(other);
			const ends = frameEnds(beyond.look, width);
			return sharesFrame(frame, beyond.frame) && ends.start === start && ends.end === end;
		};
		const endOf = (border: ParagraphFrame["top"]) => ({ border, reach: border?.space ?? 0 });
		const { between } = frame;
		const top = shares(beside.before) ? { border: null, reach: before } : endOf(frame.top);
		const bottom = shares(beside.after)
			? { border: between, reach: after + (between?.space ?? 0) }
			: endOf(frame.bottom);
		return {
			...{ ...frame, top: top.border, bottom: bottom.border },
			...{ above: top.reach, below: bottom.reach },
			start: start - (frame.left?.space ?? 0),
			end: end + (frame.right?.space ?? 0),
		};
	}

	/** The space around a paragraph, without what neighbours of one style leave out between them. */
	private spacingOf(block: ParagraphBlock, beside: Beside): { before: number; after: number } {
		const { look, styleId } = this.looks.paragraph(block);
		const joins = (other: Block | undefined) => {
			if (!look.contextualSpacing || other?.kind !== "paragraph") return false;
			return this.looks.paragraph(other).styleId === styleId;
		};
		return {
			before: joins(beside.before) ? 0 : look.spacing.before,
			after: joins(beside.after) ? 0 : look.spacing.after,
		};
	}

	/** The width of a paragraph, its indents included, when none of its lines wraps. */
	private unwrappedWidth(block: ParagraphBlock): number {
		const data = this.looks.paragraph(block);
		return knownWidth(unwrapped, data, () => {
			const { left, right, firstLine } = data.look.indent;
			const lines = this.breakParagraph(block, UNWRAPPED).lines.map((line) => line.width);
			return left + right + Math.max(0, firstLine) + Math.max(0, ...lines);
		});
	}

	/** The width that a paragraph, its indents included, needs for its longest word. */
	private unbrokenWidth(block: ParagraphBlock): number {
		const data = this.looks.paragraph(block);
		return knownWidth(unbroken, data, () => {
			const { left, right, firstLine } = data.look.indent;
			const { source } = this.sourceOf(block, UNWRAPPED);
			return left + right + Math.max(0, firstLine) + longestWord(source);
		});
	}

	/** The width of the widest part of a text, `widthOf` telling that of a paragraph. */
	private widest({ blocks }: Story, widthOf: (paragraph: ParagraphBlock) => number): number {
		const widths = blocks.map((block) =>
			block.kind === "table" ? this.frameOf(block, 0).width : widthOf(block),
		);
		return Math.max(0, ...widths);
	}

	/** The width of a text's longest line when none wraps. */
	textWidth(story: Story): number {
		return this.widest(story, (paragraph) => this.unwrappedWidth(paragraph));
	}

	/** The width of a text's longest word. */
	private wordWidth(story: Story): number {
		return this.widest(story, (paragraph) => this.unbrokenWidth(paragraph));
	}

	/** The width that the lines of a turned text take beside each other when none wraps. */
	private widthAcross(story: Story): number {
		const known = this.acrossLines.get(story);
		if (known !== undefined) return known;
		const width = stackHeight(stackBoxes(this.boxes(story, UNWRAPPED)));
		this.acrossLines.set(story, width);
		return width;
	}

	/** The width that what a cell holds takes when none of its lines wraps. */
	cellWidth({ element, story }: TableCell): number {
		return isTurned(element) ? this.widthAcross(story) : this.textWidth(story);
	}

	/** The width that what a cell holds needs. Text that is fitted into its cell needs none. */
	private leastWidth({ element, story }: TableCell): number {
		const settings = propertiesOf(findChild(element, "w:tcPr"));
		if (isTurned(element)) return this.widthAcross(story);
		if (isOn(settings.get("w:tcFitText"))) return 0;
		return isOn(settings.get("w:noWrap")) ? this.textWidth(story) : this.wordWidth(story);
	}

	/** The frame of a table in a column `width` wide. */
	private frameOf(table: TableBlock, width: number): TableFrame {
		return readTableFrame(table, this.looks, {
			width,
			cellWidth: (cell) => this.cellWidth(cell),
			leastWidth: (cell) => this.leastWidth(cell),
		});
	}

	/** A cell with its text in lines of a length. */
	private cellBox(
		{ story }: TableCell,
		frame: CellFrame,
		length: number,
		around: Surroundings,
	): CellBox {
		const { fitsText } = frame;
		const depth = (around.depth ?? 0) + 1;
		const boxes = this.boxes(story, Math.max(1, length), { ...around, fitsText, depth });
		return { frame, boxes: stackBoxes(boxes) };
	}

	/** A cell as far as its width alone tells how its text is laid out: one with turned text is still empty. */
	private levelBox(cell: TableCell, frame: CellFrame, around: Surroundings): CellBox {
		if (cell.continues || frame.direction !== "horizontal") return { frame, boxes: [] };
		const { left, right } = frame.margins;
		return this.cellBox(cell, frame, frame.width - left - right, around);
	}

	/** The cells of a table with turned text, and the last row that each goes on in, those that end first before the others. */
	private turnedCells(table: TableBlock, frame: TableFrame): TurnedCell[] {
		const grid = gridOf(table);
		const turned = grid.flatMap((cells, row) =>
			cells.flatMap(({ cell, left }, at): TurnedCell[] => {
				const own = frame.rows[row]?.cells[at];
				if (own === undefined || cell.continues || own.direction === "horizontal") return [];
				return [{ cell, frame: own, row, at, last: bottomRow(grid, row, left) }];
			}),
		);
		return turned.sort((one, other) => one.last - other.last);
	}

	/** The height that a turned text asks for: that of its longest line, up to what a page has room for. */
	private lengthOf({ cell, frame }: TurnedCell): number {
		const { top, bottom } = frame.margins;
		return Math.min(this.textWidth(cell.story) + top + bottom, this.textHeight);
	}

	/** The heights of a table's rows. Turned text that is longer than its cell is high makes the last row of that higher. */
	private rowHeights(
		{ rows }: TableFrame,
		level: readonly (readonly CellBox[])[],
		turned: readonly TurnedCell[],
	): RowSize[] {
		const sized = (row: number, needed: number): RowSize => {
			const { value, exact } = rows[row]?.height ?? { value: 0, exact: false };
			return { needed, height: exact ? value : Math.max(value, needed) };
		};
		const sizes = level.map((cells, row) => sized(row, Math.max(0, ...cells.map(filledHeight))));
		for (const each of turned) {
			const needed = this.lengthOf(each) - heightOver(sizes, each.row, each.last);
			if (needed > (sizes[each.last]?.needed ?? 0)) sizes[each.last] = sized(each.last, needed);
		}
		return sizes;
	}

	private rowBoxes(table: TableBlock, width: number, around: Surroundings): RowBox[] {
		const frame = this.frameOf(table, width);
		const cells = table.rows.map((row, index) =>
			row.cells.map((cell, at) => {
				const place = frame.rows[index]?.cells[at];
				if (place === undefined) throw new Error("A cell has no frame");
				return this.levelBox(cell, place, around);
			}),
		);
		const turned = this.turnedCells(table, frame);
		const sizes = this.rowHeights(frame, cells, turned);
		for (const { cell, frame: own, row, at, last } of turned) {
			const { top, bottom } = own.margins;
			const length = heightOver(sizes, row, last + 1) - top - bottom;
			cells[row]?.splice(at, 1, this.cellBox(cell, own, length, around));
		}
		const place = { before: 0, skip: 0, after: 0, keepsNext: false };
		const rows = cells.map((own, row): RowBox => {
			const { height, needed } = sizes[row] ?? { height: 0, needed: 0 };
			const whole = { headers: [], isRepeat: false, part: undefined };
			return { kind: "row", table, row, frame, cells: own, needed, height, ...place, ...whole };
		});
		return withHeaders(rows, frame.headerRows);
	}

	/** The lines and rows of a text in a column `width` wide. */
	boxes(story: Story, width: number, around: Surroundings = {}): Box[] {
		if ((around.depth ?? 0) > MOST_NESTED) return [];
		return story.blocks.flatMap((block, index): Box[] => {
			if (block.kind === "table") {
				return this.isAfloat(block, width, around) ? [] : this.rowBoxes(block, width, around);
			}
			const beside = { before: story.blocks[index - 1], after: story.blocks[index + 1] };
			return this.paragraphBoxes(block, { ...around, ...beside }, width);
		});
	}
}

export function isLine(box: Box): box is LineBox {
	return box.kind === "line";
}

/** Whether a row is the start of its table, and not the rest of a first row that a page ended in. */
export function startsTable({ row, part }: RowBox): boolean {
	return row === 0 && part?.isFirst !== false;
}

/** The rows of a table, each below the first `count` with those as the ones that show again above it. */
function withHeaders(rows: readonly RowBox[], count: number): RowBox[] {
	const headers = rows.slice(0, count).map((row) => ({ ...row, isRepeat: true }));
	return rows.map((row, at) => (at < count ? row : { ...row, headers }));
}

/** The paragraph or table that a box is a part of. */
export function blockOf(box: Box): Block {
	return isLine(box) ? box.block : box.table;
}

/** The width of the column that a box was laid out in. */
export function widthOf(box: Box): number {
	return isLine(box) ? box.columnWidth : box.frame.room;
}

/** The text of an equation in one line. */
function mathText(element: XmlElement): string {
	if (element.name === "m:t") return textInside(element);
	return childElements(element).map(mathText).join("");
}

/** Boxes under one another. */
export function stackBoxes(boxes: readonly Box[]): PlacedBox[] {
	let bottom = 0;
	return boxes.map((box) => {
		const top = bottom + box.before + box.skip;
		bottom = top + box.height + box.after;
		return { box, top };
	});
}

/** The height that boxes under one another take. */
export function stackHeight(boxes: readonly PlacedBox[]): number {
	const last = boxes.at(-1);
	return last === undefined ? 0 : last.top + last.box.height + last.box.after;
}
