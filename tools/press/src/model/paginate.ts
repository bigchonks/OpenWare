import {
	type Box,
	type CellBox,
	type Flow,
	type PlacedBox,
	type RowBox,
	stackBoxes,
	stackHeight,
} from "./flow.ts";
import type { HeaderSide } from "./header-place.ts";
import { isBlank, type OpenDocument, type OpenSection } from "./open-document.ts";
import { drawnMargins } from "./sections.ts";

/** A column of a page, or the part of one that a section on it takes, with what stands in it. */
interface Region {
	readonly left: number;
	readonly top: number;
	readonly boxes: PlacedBox[];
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

/** The most pages a document is laid out on, so that a damaged one cannot fill the memory. */
const MOST_PAGES = 20_000;

/** The least height a page's text has, whatever its margins and headers. */
const LEAST_HEIGHT = 24;

/** Whether a page has to end before a box, and whether it may. */
function startsPage(box: Box | undefined): boolean {
	return box?.kind === "line" && box.startsPage;
}

/** Boxes that stay on one page, as far as one holds them. */
function groupBoxes(boxes: readonly Box[]): Box[][] {
	const groups: Box[][] = [[]];
	for (const box of boxes) {
		const group = groups.at(-1);
		const last = group?.at(-1);
		if (last === undefined || (last.keepsNext && !startsPage(box))) group?.push(box);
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

/** Puts the lines and rows of a document's body on its pages. */
export class Paginator {
	private readonly document: OpenDocument;
	private readonly flow: Flow;
	private readonly laid: (TextPage & { regions: Region[] })[] = [];
	private section = 0;
	private column = 0;
	/** The place of the section's first region on the page. */
	private firstRegion = 0;
	/** Where the columns of the section start on the page, below what is on it already. */
	private top = 0;
	private bottom = 0;
	/** Where the next box goes, from the page's top. */
	private y = 0;
	private lowest = 0;

	constructor(document: OpenDocument, flow: Flow) {
		this.document = document;
		this.flow = flow;
	}

	pages(): TextPage[] {
		this.document.sections.forEach((setup, index) => {
			this.section = index;
			this.startSection(setup);
			this.fillSection(setup, index);
			if (setup.columns.length > 1 && this.continuesPage(index + 1)) this.levelSection();
		});
		return this.laid;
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
			this.top = this.lowest;
			this.column = 0;
			this.firstRegion = this.laid.at(-1)?.regions.length ?? 0;
			this.openRegion();
			return;
		}
		const parity = { evenPage: 0, oddPage: 1 }[setup.start];
		if (this.laid.length > 0 && parity !== undefined && (this.laid.length + 1) % 2 !== parity) {
			const before = this.document.sections[this.section - 1] ?? setup;
			this.laid.push({ section: this.section - 1, regions: [], ...this.textRoom(before) });
		}
		this.newPage();
	}

	/** The boxes of the body's blocks that belong to a section, each column's width being the first one's. */
	private boxesOf(setup: OpenSection, index: number): Box[] {
		const { body, sections } = this.document;
		const after = sections[index - 1]?.last ?? 0;
		let paragraph = 0;
		const blocks = body.blocks.filter((block) => {
			if (block.kind === "paragraph") paragraph = block.number;
			const at = block.kind === "paragraph" ? paragraph : paragraph + 1;
			return at > after && at <= setup.last;
		});
		return this.flow.boxes({ ...body, blocks }, setup.columns[0]?.width ?? LEAST_HEIGHT);
	}

	private fillSection(setup: OpenSection, index: number): void {
		for (const group of groupBoxes(this.boxesOf(setup, index))) this.addGroup(group);
	}

	/** Makes the section's columns on the page end level, unless a column break ends one of them. */
	private levelSection(): void {
		const regions = this.laid.at(-1)?.regions ?? [];
		const own = regions.slice(this.firstRegion);
		const boxes = own.flatMap((region) => region.boxes.map(({ box }) => box));
		if (boxes.some((box) => box.kind === "line" && box.line.ended === "column")) return;
		const count = this.setup.columns.length;
		const level = levelColumns(boxes, { count, height: this.bottom - this.top });
		if (level === undefined) return;
		regions.splice(this.firstRegion);
		this.lowest = this.top;
		level.forEach((column, index) => {
			this.column = index;
			this.openRegion();
			for (const box of column) this.place(box);
		});
	}

	private addGroup(group: readonly Box[]): void {
		const [first] = group;
		if (startsPage(first) && !this.isPageEmpty()) this.newPage();
		const height = stackHeight(stackBoxes(group)) - (group.at(-1)?.after ?? 0);
		const wholeHeight = this.bottom - this.top;
		if (height <= wholeHeight && this.y + height > this.bottom + 0.01) this.nextColumn();
		for (const box of group) this.addBox(box);
	}

	private addBox(box: Box): void {
		const isFull = this.y + box.before + box.height > this.bottom + 0.01;
		if (isFull && !this.isColumnEmpty()) this.nextColumn();
		if (box.kind === "row" && box.height > this.bottom - this.y + 0.01) this.addTallRow(box);
		else this.place(box);
		if (box.kind !== "line") return;
		if (box.line.ended === "page") this.newPage();
		if (box.line.ended === "column") this.nextColumn();
	}

	/** Puts a row that is taller than a page on as many as it takes. */
	private addTallRow(row: RowBox): void {
		let rest: RowBox | undefined = row;
		while (rest !== undefined && this.laid.length < MOST_PAGES) {
			const room = this.bottom - this.y;
			if (rest.height <= room) break;
			const [first, after] = cutRow(rest, room);
			this.place(first);
			rest = after;
			if (rest !== undefined) this.nextColumn();
		}
		if (rest !== undefined) this.place(rest);
	}

	private place(box: Box): void {
		const region = this.laid.at(-1)?.regions.at(-1);
		if (region === undefined) return;
		const top = this.y + (this.dropsSpace(box) ? 0 : box.before);
		region.boxes.push({ box, top: top - region.top });
		this.y = top + box.height + box.after;
		this.lowest = Math.max(this.lowest, this.y);
	}

	/** Whether the space before a paragraph is left out, as at the top of a page it runs on to. */
	private dropsSpace(box: Box): boolean {
		return this.isColumnEmpty() && this.laid.length > 1 && !startsPage(box) && this.y === this.top;
	}

	private isColumnEmpty(): boolean {
		return (this.laid.at(-1)?.regions.at(-1)?.boxes.length ?? 0) === 0;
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
		this.y = this.top;
		this.laid.at(-1)?.regions.push({ left, top: this.top, boxes: [] });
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
		return { top, bottom: Math.max(top + LEAST_HEIGHT, height - foot) };
	}

	/** The height of the tallest header or footer that a section shows. */
	private headerHeight({ width, margins, shown }: OpenSection, side: HeaderSide): number {
		const room = Math.max(1, width - margins.left - margins.right);
		const stories = Object.values(shown[side]).filter((story) => !isBlank(story));
		const heights = stories.map((story) => stackHeight(stackBoxes(this.flow.boxes(story, room))));
		return Math.max(0, ...heights);
	}
}
