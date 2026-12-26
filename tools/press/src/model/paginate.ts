import {
	type Box,
	type CellBox,
	type Flow,
	type LineBox,
	type PlacedBox,
	type RowBox,
	stackBoxes,
	stackHeight,
} from "./flow.ts";
import type { HeaderSide } from "./header-place.ts";
import { mirroredBy, movedLine } from "./mirrored-line.ts";
import { type NoteBoxes, NoteFoot, type NoteRule, noteRule, RULE_ROOM } from "./note-foot.ts";
import type { Note } from "./notes.ts";
import { isInTheWay, roomAround } from "./obstacle.ts";
import { isBlank, type OpenDocument, type OpenSection } from "./open-document.ts";
import { type ObstaclePlaces, PageObstacles } from "./page-obstacles.ts";
import type { SizingPage } from "./relative-size.ts";
import { drawnMargins } from "./sections.ts";
import type { Block } from "./stories.ts";
import type { ViewFrame } from "./view-frame.ts";

/** A column of a page, or the part of one that a section on it takes, with what stands in it. Places are measured from its corner. */
interface Region {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly boxes: readonly PlacedBox[];
	/** The endnotes after the text, then the footnotes at the foot of the page. */
	readonly notes: readonly NoteBoxes<PlacedBox>[];
	readonly rules: readonly NoteRule[];
}

/** A column while things are added to it. */
interface DraftRegion extends Pick<Region, "left" | "top" | "width"> {
	/** The place of its section, from 0. */
	readonly section: number;
	readonly boxes: PlacedBox[];
	readonly endnotes: { readonly note: Note; readonly boxes: PlacedBox[] }[];
	/** The line above the first endnote. */
	readonly rules: NoteRule[];
	readonly foot: NoteFoot;
}

/** A page of the body's text. */
export interface TextPage {
	/** The place of its section, from 0. */
	readonly section: number;
	readonly regions: readonly Region[];
	/** Where the room for the text starts below the header, and where it ends above the footer. */
	readonly top: number;
	readonly bottom: number;
}

interface DraftPage extends Omit<TextPage, "regions"> {
	readonly regions: DraftRegion[];
}

/** The most pages a document is laid out on, so that a damaged one cannot fill the memory. */
const MOST_PAGES = 20_000;

/** The height of the room that a page without an end has for its text, in points: more than any text takes. */
const ENDLESS_HEIGHT = 1e9;

/** How often text is placed again for the objects that it goes round, which move with it. */
const MOST_PASSES = 6;

/** The least height a page's text has, whatever its margins and headers. */
const LEAST_HEIGHT = 24;

/** The width of the text of a section that tells of no columns. */
const LEAST_WIDTH = 24;

/** Whether a page has to end before a box, and whether it may. */
function startsPage(box: Box | undefined): boolean {
	return box?.kind === "line" && box.startsPage;
}

/** Whether a box stays on the page of the one after it, which the last one has none of. */
function staysWith(box: Box | undefined, next: Box | undefined): boolean {
	return box?.keepsNext === true && next !== undefined && !startsPage(next);
}

/** Boxes that stay on one page, as far as one holds them. */
function groupBoxes(boxes: readonly Box[]): Box[][] {
	const groups: Box[][] = [[]];
	for (const box of boxes) {
		const group = groups.at(-1);
		const last = group?.at(-1);
		if (last === undefined || staysWith(last, box)) group?.push(box);
		else groups.push([box]);
	}
	return groups;
}

/** Boxes in columns of a height, those that stay together in one, or undefined when they take more columns or height. */
function fillColumns(
	boxes: readonly Box[],
	{ count, height }: { count: number; height: number },
): Box[][] | undefined {
	const fits = (column: readonly Box[]) =>
		stackHeight(stackBoxes(column)) - (column.at(-1)?.after ?? 0) <= height + 0.01;
	const columns: Box[][] = [];
	for (const group of groupBoxes(boxes)) {
		const joined = [...(columns.at(-1) ?? []), ...group];
		if (columns.length > 0 && fits(joined)) columns[columns.length - 1] = joined;
		else if (columns.length < count && fits(group)) columns.push(group);
		else return undefined;
	}
	return columns;
}

/** How often the height of level columns is halved in on, to less than a tenth of a point on any page. */
const LEVEL_STEPS = 16;

/** Boxes in the lowest columns that hold them, or undefined when none within `height` do. */
function levelColumns(
	boxes: readonly Box[],
	{ count, height }: { count: number; height: number },
): Box[][] | undefined {
	let level = fillColumns(boxes, { count, height });
	let [low, high] = [0, height];
	for (let step = 0; step < LEVEL_STEPS && level !== undefined; step += 1) {
		const middle = (low + high) / 2;
		const lower = fillColumns(boxes, { count, height: middle });
		if (lower === undefined) low = middle;
		else [level, high] = [lower, middle];
	}
	return level;
}

/** The paragraph or table that a box is a part of. */
function blockOf(box: Box): Block {
	return box.kind === "line" ? box.block : box.table;
}

/** Puts boxes back before those still to be placed, which stand in reverse. */
function putBack(pending: Box[], boxes: readonly Box[]): void {
	for (const box of boxes.toReversed()) pending.push(box);
}

/** Takes the lines left of the next paragraph, or the rows left of the next table. */
function takeBlock(pending: Box[]): Box[] {
	const next = pending.at(-1);
	if (next === undefined) return [];
	const block = blockOf(next);
	const start = pending.findLastIndex((box) => blockOf(box) !== block) + 1;
	return pending.splice(start).reverse();
}

function isLine(box: Box): box is LineBox {
	return box.kind === "line";
}

/** The part of a row's cells that fits in `room`, and the rest. */
function cutRow(row: RowBox, room: number): [RowBox, RowBox | undefined] {
	const part = (cells: readonly CellBox[], height: number): RowBox => ({ ...row, cells, height });
	const split = row.cells.map(({ frame, boxes }) => {
		const inside = room - frame.margins.top - frame.margins.bottom;
		const fits = (each: PlacedBox) => each.top + each.box.height <= inside;
		const cut = boxes.findIndex((each) => !fits(each));
		const at = cut < 0 ? boxes.length : Math.max(cut, boxes.length > 0 ? 1 : 0);
		const rest = stackBoxes(boxes.slice(at).map(({ box }) => box));
		return { first: { frame, boxes: boxes.slice(0, at) }, rest: { frame, boxes: rest } };
	});
	const first = part(
		split.map((each) => each.first),
		room,
	);
	const rest = split.map((each) => each.rest);
	if (rest.every(({ boxes }) => boxes.length === 0)) return [first, undefined];
	const heights = rest.map(
		({ frame, boxes }) => stackHeight(boxes) + frame.margins.top + frame.margins.bottom,
	);
	return [first, part(rest, Math.max(...heights))];
}

/** The height that the footnotes of a section take of a page, which is that of its fullest column. */
function footHeight(regions: readonly DraftRegion[]): number {
	return Math.max(0, ...regions.map(({ foot }) => foot.height));
}

/** A column with its footnotes, which end at `bottom` on the page. */
function finishRegion(region: DraftRegion, bottom: number): Region {
	const { left, top, width, boxes, endnotes, rules, foot } = region;
	const start = bottom - foot.height - top;
	return {
		...{ left, top, width, boxes },
		notes: [...endnotes, ...foot.placed(start)],
		rules: [...rules, ...foot.rule(start, width)],
	};
}

/** A page with the footnotes at its foot, those of its last section the lowest. */
function finishPage(page: DraftPage): TextPage {
	const sections = [...Map.groupBy(page.regions, ({ section }) => section).values()];
	let { bottom } = page;
	const finished = sections.reverse().map((regions) => {
		const placed = regions.map((region) => finishRegion(region, bottom));
		bottom -= footHeight(regions);
		return placed;
	});
	return { ...page, regions: finished.reverse().flat() };
}

/** What pages are filled with. */
interface PageSource {
	readonly document: OpenDocument;
	readonly flow: Flow;
	/** What a view lays the text out in, or undefined for the document's pages. */
	readonly frame: ViewFrame | undefined;
}

/** Puts the lines and rows of a document's body and its notes on its pages. */
class Paginator {
	private readonly document: OpenDocument;
	private readonly flow: Flow;
	/** What a view lays the text out in, which goes on past its breaks, or undefined for the document's pages. */
	private readonly frame: ViewFrame | undefined;
	private readonly obstacles: PageObstacles;
	private readonly laid: DraftPage[] = [];
	private section = 0;
	private column = 0;
	/** The place of the section's first region on the page. */
	private firstRegion = 0;
	/** Where the columns of the section start on the page, below what is on it already. */
	private top = 0;
	private bottom = 0;
	/** What the columns so far had no room for of their footnotes, for the next one to start with. */
	private leftNotes: readonly NoteBoxes[] = [];
	/** The endnote that boxes are placed for, or undefined for the body. */
	private endnote: Note | undefined;
	/** Where the next box goes, from the page's top. */
	private y = 0;
	private lowest = 0;
	/** The paragraph or table last broken for the objects near it, and the column that was for. */
	private fitted: { readonly block: Block; readonly region: DraftRegion | undefined } | undefined;

	constructor({ document, flow, frame }: PageSource, obstacles: PageObstacles) {
		this.document = document;
		this.flow = flow;
		this.frame = frame;
		this.obstacles = obstacles;
	}

	pages(): TextPage[] {
		this.document.sections.forEach((setup, index) => {
			this.section = index;
			this.startSection(setup);
			this.fillSection(setup, index);
			if (setup.columns.length > 1 && this.continuesPage(index + 1)) this.levelSection();
		});
		this.addEndnotes();
		while (this.leftNotes.length > 0 && this.laid.length < MOST_PAGES) this.nextColumn();
		return this.laid.map((page) => finishPage(this.withEnd(page)));
	}

	/** A page that ends below its text and footnotes where a view shows them all on one. */
	private withEnd(page: DraftPage): DraftPage {
		if (!this.frame?.isEndless) return page;
		const sections = Map.groupBy(page.regions, ({ section }) => section).values();
		const notesHeight = [...sections].reduce((sum, regions) => sum + footHeight(regions), 0);
		return { ...page, bottom: this.lowest + notesHeight };
	}

	/** Whether a page has to end before a box. */
	private breaksBefore(box: Box | undefined): boolean {
		return this.frame === undefined && startsPage(box);
	}

	private get region(): DraftRegion | undefined {
		return this.laid.at(-1)?.regions.at(-1);
	}

	/** Where the room for the text ends, above the footnotes of its column. */
	private get floor(): number {
		return this.bottom - (this.region?.foot.height ?? 0);
	}

	/** The width that text is laid out in: each column has that of the first one. */
	private get textWidth(): number {
		return this.setup.columns[0]?.width ?? LEAST_WIDTH;
	}

	private get setup(): OpenSection {
		const setup = this.document.sections[this.section];
		if (setup === undefined) throw new Error("The document has no such section");
		return setup;
	}

	/** Whether the section at a place starts on the page that the one before it ends on. */
	private continuesPage(index: number): boolean {
		const before = this.document.sections[index - 1];
		const setup = this.document.sections[index];
		const samePaper = before?.width === setup?.width && before?.height === setup?.height;
		return before !== undefined && setup?.start === "continuous" && samePaper;
	}

	private startSection(setup: OpenSection): void {
		if (this.continuesPage(this.section)) {
			this.continuePage();
			return;
		}
		const parity = { evenPage: 0, oddPage: 1 }[setup.start];
		if (this.laid.length > 0 && parity !== undefined && (this.laid.length + 1) % 2 !== parity) {
			const before = this.document.sections[this.section - 1] ?? setup;
			this.laid.push({ section: this.section - 1, regions: [], ...this.textRoom(before) });
		}
		this.newPage();
	}

	/** Starts the section below the one before it and above the footnotes of that, or on a new page where those leave no room. */
	private continuePage(): void {
		const regions = this.laid.at(-1)?.regions ?? [];
		const notesHeight = footHeight(regions.slice(this.firstRegion));
		if (notesHeight > 0 && this.bottom - notesHeight - this.lowest < LEAST_HEIGHT) {
			this.newPage();
			return;
		}
		this.bottom -= notesHeight;
		this.top = this.lowest;
		this.column = 0;
		this.firstRegion = regions.length;
		this.openRegion();
	}

	/** The boxes of the body's blocks that belong to a section. */
	private boxesOf(setup: OpenSection, index: number): Box[] {
		const { body, sections } = this.document;
		const after = sections[index - 1]?.last ?? 0;
		let paragraph = 0;
		const blocks = body.blocks.filter((block) => {
			if (block.kind === "paragraph") paragraph = block.number;
			const at = block.kind === "paragraph" ? paragraph : paragraph + 1;
			return at > after && at <= setup.last;
		});
		return this.flow.boxes({ ...body, blocks }, this.textWidth);
	}

	private fillSection(setup: OpenSection, index: number): void {
		this.addBoxes(this.boxesOf(setup, index));
	}

	/** Puts the endnotes after the text, below a line. */
	private addEndnotes(): void {
		const notes = this.boxesOfNotes(this.document.notes.endnote);
		const [first] = notes.flatMap(({ boxes }) => boxes);
		if (first === undefined) return;
		const isFull = this.y + RULE_ROOM + first.height > this.floor + 0.01;
		if (isFull && !this.isColumnEmpty()) this.nextColumn();
		const { region } = this;
		region?.rules.push(noteRule(this.y - region.top, region.width));
		this.y += RULE_ROOM;
		for (const { note, boxes } of notes) {
			this.endnote = note;
			this.addBoxes(boxes);
		}
	}

	private boxesOfNotes(notes: readonly Note[]): NoteBoxes[] {
		return notes.map((note) => ({ note, boxes: this.flow.boxes(note.story, this.textWidth) }));
	}

	/** Makes the section's columns on the page end level, unless a column break ends one of them or a footnote goes on from another page or to one. */
	private levelSection(): void {
		const regions = this.laid.at(-1)?.regions ?? [];
		const own = regions.slice(this.firstRegion);
		const boxes = own.flatMap((region) => region.boxes.map(({ box }) => box));
		if (boxes.some((box) => box.kind === "line" && box.line.ended === "column")) return;
		if (this.leftNotes.length > 0 || own.some(({ foot }) => foot.continues)) return;
		if (this.obstacles.on(this.laid.length - 1).length > 0) return;
		const count = this.setup.columns.length;
		const notesHeight = own.reduce((sum, { foot }) => sum + foot.height, 0);
		const level = levelColumns(boxes, { count, height: this.bottom - this.top - notesHeight });
		if (level === undefined) return;
		regions.splice(this.firstRegion);
		this.lowest = this.top;
		level.forEach((column, index) => {
			this.column = index;
			this.openRegion();
			for (const box of column) this.place(box);
		});
	}

	/** Adds boxes one group after another, the text near objects broken anew to go round them. */
	private addBoxes(boxes: readonly Box[]): void {
		const pending = boxes.toReversed();
		let isSplit = false;
		while (pending.length > 0) {
			let group = this.nextGroup(pending);
			if (!isSplit && this.makesRoom(group)) {
				putBack(pending, group);
				group = this.nextGroup(pending);
			}
			const rest = this.addGroup(group);
			putBack(pending, rest);
			isSplit = rest.length > 0;
		}
	}

	/** Takes the next boxes that stay together, as far as one page holds them. */
	private nextGroup(pending: Box[]): Box[] {
		const group: Box[] = [];
		do {
			this.fitNext(pending, group);
			const next = pending.pop();
			if (next !== undefined) group.push(next);
		} while (staysWith(group.at(-1), pending.at(-1)));
		return group;
	}

	/** Has the text that comes next go round the objects near it, below the boxes of its group before it. */
	private fitNext(pending: Box[], group: readonly Box[]): void {
		const next = pending.at(-1);
		if (next === undefined || !this.obstacles.hasAny) return;
		const [block, { region }] = [blockOf(next), this];
		if (this.fitted?.block === block && this.fitted.region === region) return;
		this.fitted = { block, region };
		const boxes = takeBlock(pending);
		const top = group.length === 0 ? this.y : this.y + stackHeight(stackBoxes(group));
		const lines = boxes.filter(isLine);
		const fitted = lines.length > 0 ? this.fitLines(lines, top) : this.fitRows(boxes, top);
		putBack(pending, fitted);
	}

	/** The lines left of a paragraph as they go round the objects near them, from a height of the page on. */
	private fitLines(lines: readonly LineBox[], y: number): LineBox[] {
		const { region } = this;
		const plain = this.flow.linesAround(lines, undefined);
		const [first] = plain;
		if (region === undefined || first === undefined) return plain;
		const isFirst = y === this.top && this.isColumnEmpty();
		const top = y + (isFirst && this.dropsSpace(first) ? 0 : first.before);
		if (first.line.start === 0) this.anchorObjects(first, top);
		const obstacles = this.obstacles.on(this.laid.length - 1);
		const height = stackHeight(stackBoxes(plain));
		// The lines are broken for an odd page, and moved with their room once they are placed.
		const column = { left: region.left + this.mirroredBy(first), width: region.width };
		if (!isInTheWay(obstacles, column, { top, height })) return plain;
		return this.flow.linesAround(lines, (line) => {
			const room = roomAround(obstacles, column, { ...line, top: top + line.top });
			const isLost = top + line.top + room.skip + line.height > this.floor + 0.01;
			// Objects that leave a whole column no room would keep the text from ever being placed.
			if (isFirst && line.top === 0 && isLost) return { skip: 0, slots: [[0, region.width]] };
			return room;
		});
	}

	/** How far a line moves to the right on the last page, where a view has no facing pages. */
	private mirroredBy(box: LineBox): number {
		if (this.frame !== undefined) return 0;
		return mirroredBy(this.document.looks, box, this.laid.length);
	}

	/** The rows left of a table, moved down together where an object is in their way. */
	private fitRows(rows: readonly Box[], y: number): readonly Box[] {
		const [{ region }, [first, ...others]] = [this, rows];
		if (region === undefined || first?.kind !== "row") return rows;
		const { left, width } = first.frame;
		const column = { left: region.left + left, width };
		const height = Math.min(stackHeight(stackBoxes(rows)), Math.max(first.height, this.floor - y));
		const obstacles = this.obstacles.on(this.laid.length - 1);
		const { skip } = roomAround(obstacles, column, { top: y, height, least: width });
		const isLost = y + skip + first.height > this.floor + 0.01;
		if (isLost && y === this.top && this.isColumnEmpty()) return rows;
		return [{ ...first, skip }, ...others];
	}

	/** Has the objects anchored to a paragraph stand where its first line is at a height of the page. */
	private anchorObjects(box: LineBox, top: number): void {
		const { block, line } = movedLine(box, this.mirroredBy(box));
		const { region, setup } = this;
		if (region === undefined) return;
		const number = this.laid.length;
		const { width, height, margins } = setup;
		const sizing: SizingPage = {
			...{ width, height, isEven: number % 2 === 0 },
			margins: drawnMargins(margins, number, this.document.mirrorMargins),
		};
		const anchor = { left: region.left, top, box: { line: { left: line.left, skip: 0 } } };
		this.obstacles.anchor(block, { page: number - 1, line: anchor, sizing });
	}

	/** Goes on in a new column or on a new page where a group has to start there or has no room. Tells whether it did. */
	private makesRoom(group: readonly Box[]): boolean {
		const startsNew = this.breaksBefore(group[0]) && !this.isPageEmpty();
		if (startsNew) this.newPage();
		const height = stackHeight(stackBoxes(group)) - (group.at(-1)?.after ?? 0);
		const wholeHeight = this.bottom - this.top;
		const withNotes = height + this.footGrowth(group.flatMap((box) => this.footnotesOf(box)));
		// Footnotes that no page has room for beside their marks go on at the foot of the next one.
		const needed = withNotes <= wholeHeight ? withNotes : height;
		const isFull = needed <= wholeHeight && this.y + needed > this.floor + 0.01;
		if (isFull) this.nextColumn();
		return startsNew || isFull;
	}

	/** Adds boxes up to the first that goes to another column than the one before it, and returns the rest. */
	private addGroup(group: readonly Box[]): readonly Box[] {
		let { region } = this;
		for (const [at, box] of group.entries()) {
			if (this.isFull(box)) this.nextColumn();
			if (this.region !== region && this.obstacles.hasAny) return group.slice(at);
			region = this.region;
			this.addBox(box);
		}
		return [];
	}

	private footnotesOf(box: Box): NoteBoxes[] {
		return this.boxesOfNotes(this.flow.footnotesOf(box));
	}

	/** How much higher some notes would make the foot of the column. */
	private footGrowth(notes: readonly NoteBoxes[]): number {
		return this.region?.foot.growthOf(notes) ?? 0;
	}

	/** Whether a box has no room in the column, below what is there already. */
	private isFull(box: Box): boolean {
		const [note] = this.footnotesOf(box);
		const start = note === undefined ? [] : [{ ...note, boxes: note.boxes.slice(0, 1) }];
		const height = box.before + box.skip + box.height + this.footGrowth(start);
		return this.y + height > this.floor + 0.01 && !this.isColumnEmpty();
	}

	private addBox(box: Box): void {
		if (box.kind === "row" && box.height > this.floor - this.y + 0.01) this.addTallRow(box);
		else this.place(box);
		if (box.kind !== "line" || this.frame !== undefined) return;
		if (box.line.ended === "page") this.newPage();
		if (box.line.ended === "column") this.nextColumn();
	}

	/** Puts a row that is taller than a page on as many as it takes. */
	private addTallRow(row: RowBox): void {
		let rest: RowBox | undefined = row;
		while (rest !== undefined && this.laid.length < MOST_PAGES) {
			const room = this.floor - this.y;
			if (rest.height <= room) break;
			const [first, after] = cutRow(rest, room);
			this.place(first);
			rest = after;
			if (rest !== undefined) this.nextColumn();
		}
		if (rest !== undefined) this.place(rest);
	}

	private place(box: Box): void {
		const { region } = this;
		if (region === undefined) return;
		const top = this.y + (this.dropsSpace(box) ? 0 : box.before) + box.skip;
		this.boxesFor(region).push({ box, top: top - region.top });
		this.y = top + box.height + box.after;
		this.lowest = Math.max(this.lowest, this.y);
		this.addFootnotes(region, box, this.bottom - top - box.height);
	}

	/** What the next box is added to: the text of a column, or that of an endnote in it. */
	private boxesFor({ boxes, endnotes }: DraftRegion): PlacedBox[] {
		if (this.endnote === undefined) return boxes;
		const last = endnotes.at(-1);
		if (last?.note === this.endnote) return last.boxes;
		const added = { note: this.endnote, boxes: [] };
		endnotes.push(added);
		return added.boxes;
	}

	/** Puts the footnotes of a box at the foot of its column, which may take `room`. */
	private addFootnotes({ foot }: DraftRegion, box: Box, room: number): void {
		const notes = this.footnotesOf(box);
		if (notes.length === 0) return;
		const isFull = this.leftNotes.length > 0;
		this.leftNotes = [...this.leftNotes, ...(isFull ? notes : foot.add(notes, room))];
	}

	/** Whether the space before a paragraph is left out, as at the top of a page it runs on to. */
	private dropsSpace(box: Box): boolean {
		return (
			this.isColumnEmpty() && this.laid.length > 1 && !this.breaksBefore(box) && this.y === this.top
		);
	}

	private isColumnEmpty(): boolean {
		const { boxes = [], endnotes = [] } = this.region ?? {};
		return boxes.length === 0 && endnotes.length === 0;
	}

	private isPageEmpty(): boolean {
		return this.laid.at(-1)?.regions.every((region) => region.boxes.length === 0) ?? true;
	}

	private nextColumn(): void {
		if (this.column + 1 >= this.setup.columns.length) {
			this.newPage();
			return;
		}
		this.column += 1;
		this.openRegion();
	}

	private openRegion(): void {
		const { margins, columns } = this.setup;
		const drawn = drawnMargins(margins, this.laid.length, this.document.mirrorMargins);
		const left = drawn.left + (columns[this.column]?.left ?? 0);
		const { top, section, textWidth: width } = this;
		const foot = new NoteFoot(this.leftNotes.length > 0);
		this.y = top;
		this.laid
			.at(-1)
			?.regions.push({ left, top, width, section, boxes: [], endnotes: [], rules: [], foot });
		this.leftNotes = this.continueNotes(foot);
	}

	/** Puts what is left of the footnotes before a column at its foot, and returns what that has no room for. */
	private continueNotes(foot: NoteFoot): NoteBoxes[] {
		const room = this.bottom - this.top - LEAST_HEIGHT;
		const isWhole = this.laid.at(-1)?.top === this.top;
		return isWhole ? foot.addSome(this.leftNotes, room) : foot.add(this.leftNotes, room);
	}

	private newPage(): void {
		if (this.laid.length >= MOST_PAGES) return;
		const { top, bottom } = this.textRoom(this.setup);
		this.laid.push({ section: this.section, regions: [], top, bottom });
		this.column = 0;
		this.firstRegion = 0;
		this.top = top;
		this.bottom = bottom;
		this.lowest = top;
		this.openRegion();
	}

	/** Where the text of a section's pages starts and ends, between its margins and clear of its headers and footers. */
	private textRoom(setup: OpenSection): { top: number; bottom: number } {
		const { height, margins, distance } = setup;
		const top = Math.max(margins.top, distance.header + this.headerHeight(setup, "header"));
		const foot = Math.max(margins.bottom, distance.footer + this.headerHeight(setup, "footer"));
		const end = this.frame?.isEndless ? ENDLESS_HEIGHT : height - foot;
		return { top, bottom: Math.max(top + LEAST_HEIGHT, end) };
	}

	/** The height of the tallest header or footer that a section shows. */
	private headerHeight({ width, margins, shown }: OpenSection, side: HeaderSide): number {
		const room = Math.max(1, width - margins.left - margins.right);
		const stories = Object.values(shown[side]).filter((story) => !isBlank(story));
		const heights = stories.map((story) => stackHeight(stackBoxes(this.flow.boxes(story, room))));
		return Math.max(0, ...heights);
	}
}

/** The pages that a document's body and notes take. Text goes round the objects that ask for it, which stand with the text they are anchored to, so it is placed until neither moves the other. */
export function paginate(source: PageSource): TextPage[] {
	let places: ObstaclePlaces = new Map();
	for (let pass = 1; ; pass += 1) {
		const obstacles = new PageObstacles(source.document, places);
		const pages = new Paginator(source, obstacles).pages();
		if (obstacles.isSettled || pass === MOST_PASSES) return pages;
		places = obstacles.places;
	}
}
