import { type Box, stackBoxes, stackHeight } from "./flow.ts";

/** The columns that boxes are put in. */
interface Columns {
	/** The width of each column in points, from left to right. */
	readonly widths: readonly number[];
	readonly height: number;
	/** Boxes as they are in a column of a width. */
	readonly fit: (boxes: readonly Box[], width: number) => readonly Box[];
}

/** How often the height of level columns is halved in on, to less than a tenth of a point on any page. */
const LEVEL_STEPS = 16;

/** Whether a page has to end before a box. */
export function startsPage(box: Box | undefined): boolean {
	return box?.kind === "line" && box.startsPage;
}

/** Whether a box stays on the page of the one after it, which the last one has none of. */
export function staysWith(box: Box | undefined, next: Box | undefined): boolean {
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

/** The first boxes that a column of a height holds, those that stay together all or none of them. */
function fillColumn(boxes: readonly Box[], height: number): Box[] {
	let column: Box[] = [];
	for (const group of groupBoxes(boxes)) {
		const joined = [...column, ...group];
		const taken = stackHeight(stackBoxes(joined)) - (joined.at(-1)?.after ?? 0);
		if (taken > height + 0.01) break;
		column = joined;
	}
	return column;
}

/** Boxes in columns of a height, or undefined when they take more columns or height. */
function fillColumns(boxes: readonly Box[], { widths, height, fit }: Columns): Box[][] | undefined {
	const columns: Box[][] = [];
	let rest = boxes;
	for (const width of widths) {
		if (rest.length === 0) break;
		const fitted = fit(rest, width);
		const column = fillColumn(fitted, height);
		if (column.length === 0) return undefined;
		columns.push(column);
		rest = fitted.slice(column.length);
	}
	return rest.length === 0 ? columns : undefined;
}

/** Boxes in the lowest columns that hold them, or undefined when none within the height do. */
export function levelColumns(boxes: readonly Box[], columns: Columns): Box[][] | undefined {
	let level = fillColumns(boxes, columns);
	let [low, high] = [0, columns.height];
	for (let step = 0; step < LEVEL_STEPS && level !== undefined; step += 1) {
		const middle = (low + high) / 2;
		const lower = fillColumns(boxes, { ...columns, height: middle });
		if (lower === undefined) low = middle;
		else [level, high] = [lower, middle];
	}
	return level;
}
