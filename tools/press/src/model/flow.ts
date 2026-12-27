import { fontVersion } from "./fonts.ts";
import {
	type BrokenParagraph,
	breakLines,
	type InlineObject,
	type Label,
	type LabelSource,
	type Line,
	type LineSource,
	needsMarkRoom,
} from "./lines.ts";
import type { LookedPiece, Looks, ParagraphData } from "./looks.ts";
import { type Note, type Notes, noteAround } from "./notes.ts";
import type { OpenDocument } from "./open-document.ts";
import { type PageNumbers, pageFieldText } from "./page-fields.ts";
import { type LineFrame, type ParagraphFrame, reachOf, sharesFrame } from "./paragraph-frame.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { objectAround } from "./places.ts";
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
import { childElements, textInside, type XmlElement } from "./xml.ts";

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
}

/** A cell with what stands in it. Lengths are points from the table's left edge and the row's top. */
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

/** The width of each paragraph's longest line when none wraps, with the fonts of a version. */
const unwrapped = new WeakMap<ParagraphData, { version: number; width: number }>();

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

/** Where the text of a paragraph with indents starts and ends in a column, whichever of its lines goes out furthest. */
function frameEnds({ left, right, firstLine }: ParagraphLook["indent"], width: number) {
	return { start: left + Math.min(0, firstLine), end: width - right };
}

/** Breaks the texts of a document into lines and rows. */
export class Flow {
	private readonly looks: Looks;
	private readonly defaultTab: number;
	private readonly decimalSymbol: string;
	private readonly showsMarks: boolean;
	private readonly labels = new Map<ParagraphBlock, LabelSource>();
	private readonly notes: Notes;
	/** What the marks of notes in the body read. */
	private readonly noteMarks: ReadonlyMap<XmlElement, string>;
	/** The footnotes whose marks are in a paragraph. */
	private readonly footnotes: ReadonlyMap<ParagraphBlock, readonly Note[]>;
	/** The tables that ask for text round them, by the paragraph each is anchored to. */
	private readonly anchoredTables: ReadonlyMap<ParagraphBlock, readonly FloatingTable[]>;
	private readonly floatingOnes: ReadonlySet<TableBlock>;
	/** Whether each of those met so far floats, which one higher than a page does not. */
	private readonly afloat = new Map<TableBlock, boolean>();
	private readonly pageHeight: number;

	/** `floats` tells whether tables that ask for text round them stand apart from it, rather than in line. */
	constructor(document: OpenDocument, showsMarks: boolean, floats: boolean) {
		this.looks = document.looks;
		this.defaultTab = document.defaultTab;
		this.decimalSymbol = document.decimalSymbol;
		this.showsMarks = showsMarks;
		this.notes = document.notes;
		const { footnote, endnote } = document.notes;
		this.noteMarks = new Map([...footnote, ...endnote].map((note) => [note.reference, note.mark]));
		this.footnotes = Map.groupBy(footnote, ({ paragraph }) => paragraph);
		const level = document.stories.filter(({ where }) => objectAround(where) === undefined);
		this.anchoredTables = floatingTables(floats ? level : []);
		const tables = [...this.anchoredTables.values()].flat();
		this.floatingOnes = new Set(tables.map(({ table }) => table));
		this.pageHeight = Math.min(...document.sections.map(({ height }) => height));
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
			.filter(({ table }) => this.isAfloat(table, columnWidth))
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
		const marks = data.pieces.map((piece) => fieldText(piece) ?? "").join(" ");
		const showsMarks = this.showsMarks && data.pieces.some(needsMarkRoom);
		const key = `${fontVersion()} ${width} ${defaultTab} ${decimalSymbol} ${label?.text} ${isLast} ${showsMarks} ${marks.trim()}`;
		const object = (piece: LookedPiece) => this.objectOf(piece, block.story.part);
		const stops = { defaultTab, decimalSymbol };
		const source = { data, width, ...stops, label, isLast, showsMarks, object, fieldText };
		return { source, key };
	}

	private breakParagraph(
		block: ParagraphBlock,
		width: number,
		numbers?: PageNumbers,
	): BrokenParagraph {
		const { source, key } = this.sourceOf(block, width, numbers);
		const { data } = source;
		const kept = broken.get(data) ?? [];
		const known = kept.find((each) => each.key === key);
		if (known !== undefined) return known;
		const lines = { ...breakLines(source), key };
		broken.set(data, [lines, ...kept].slice(0, MOST_BROKEN));
		return lines;
	}

	private paragraphBoxes(block: ParagraphBlock, beside: Beside, width: number): LineBox[] {
		const broken = this.breakParagraph(block, width, beside.numbers);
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
			: breakLines({
					...{ ...source, from },
					...(from > 0 && { beside: first.line.beside }),
					...(room && { room }),
				});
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
			return first.row > 0 ? own : this.rowBoxes(first.table, width, {});
		});
	}

	/** The boxes of lines that end a paragraph, all of it where they start it. */
	private lineBoxes(
		{ lines, label }: BrokenParagraph,
		{ block, width, before, after, frame }: ParagraphEnds,
	): LineBox[] {
		const { look } = this.looks.paragraph(block);
		const bars = look.tabs.filter(({ kind }) => kind === "bar").map(({ position }) => position);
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
		const { start, end } = frameEnds(look.indent, width);
		const shares = (other: Block | undefined) => {
			if (other?.kind !== "paragraph") return false;
			const beyond = this.looks.paragraph(other);
			const ends = frameEnds(beyond.look.indent, width);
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
		const version = fontVersion();
		const known = unwrapped.get(data);
		if (known?.version === version) return known.width;
		const { left, right, firstLine } = data.look.indent;
		const lines = this.breakParagraph(block, UNWRAPPED).lines.map((line) => line.width);
		const width = left + right + Math.max(0, firstLine) + Math.max(0, ...lines);
		unwrapped.set(data, { version, width });
		return width;
	}

	/** The width of a text's longest line when none wraps. */
	textWidth({ blocks }: Story): number {
		const widthOf = (block: Block): number =>
			block.kind === "table" ? this.frameOf(block, 0).width : this.unwrappedWidth(block);
		return Math.max(0, ...blocks.map(widthOf));
	}

	/** The frame of a table in a column `width` wide. */
	private frameOf(table: TableBlock, width: number): TableFrame {
		return readTableFrame(table, this.looks, {
			width,
			textWidth: ({ story }) => this.textWidth(story),
		});
	}

	private cellBox(cell: TableCell, frame: CellFrame, around: Surroundings): CellBox {
		if (cell.continues) return { frame, boxes: [] };
		const { left, right } = frame.margins;
		const boxes = this.boxes(cell.story, Math.max(1, frame.width - left - right), {
			...around,
			depth: (around.depth ?? 0) + 1,
		});
		return { frame, boxes: stackBoxes(boxes) };
	}

	private rowBoxes(table: TableBlock, width: number, around: Surroundings): RowBox[] {
		const frame = this.frameOf(table, width);
		return table.rows.map((row, index) => {
			const cells = row.cells.map((cell, at) => {
				const place = frame.rows[index]?.cells[at];
				if (place === undefined) throw new Error("A cell has no frame");
				return this.cellBox(cell, place, around);
			});
			const filled = cells.map(
				({ frame: each, boxes }) => stackHeight(boxes) + each.margins.top + each.margins.bottom,
			);
			const least = frame.rows[index]?.height ?? { value: 0, exact: false };
			const needed = Math.max(0, ...filled);
			const height = least.exact ? least.value : Math.max(least.value, needed);
			const place = { before: 0, skip: 0, height, after: 0, keepsNext: false };
			return { kind: "row", table, row: index, frame, cells, needed, ...place };
		});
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
