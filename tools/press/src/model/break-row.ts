import { type CellBox, type PlacedBox, type RowBox, stackBoxes, stackHeight } from "./flow.ts";

/** A row that a page ends in: what stays there, and what goes on on the next page, or undefined where nothing does. */
interface BrokenRow {
	readonly first: RowBox;
	readonly rest: RowBox | undefined;
}

function marginsOf({ frame: { margins } }: CellBox): number {
	return margins.top + margins.bottom;
}

/** How many of the lines and rows in a cell fit in `room`, whatever they stay together with. The lines of turned text stand beside each other, so that all of it fits or none. */
function countFitting(cell: CellBox, room: number): number {
	const { frame, boxes } = cell;
	if (frame.direction !== "horizontal") return boxes.length;
	const inside = room - marginsOf(cell);
	const over = boxes.findIndex(({ top, box }) => top + box.height > inside);
	return over < 0 ? boxes.length : over;
}

/** How many of the lines and rows in a cell stay in `room`, none apart from the next one that it keeps with. */
function countKept(cell: CellBox, room: number): number {
	const { boxes } = cell;
	let count = countFitting(cell, room);
	if (count === boxes.length) return count;
	while (count > 0 && boxes[count - 1]?.box.keepsNext) count -= 1;
	return count;
}

function restOf(boxes: readonly PlacedBox[], from: number): PlacedBox[] {
	return stackBoxes(boxes.slice(from).map(({ box }) => box));
}

function heightOf(cells: readonly CellBox[]): number {
	return Math.max(...cells.map((cell) => stackHeight(cell.boxes) + marginsOf(cell)));
}

/** A row with each cell's boxes up to where `countIn` tells left in `room`, and the others in a row of their own. */
function brokenAt(row: RowBox, room: number, countIn: (cell: CellBox) => number): BrokenRow {
	const counts = row.cells.map(countIn);
	const upper = row.cells.map((cell, at) => ({ ...cell, boxes: cell.boxes.slice(0, counts[at]) }));
	const lower = row.cells.map((cell, at) => ({
		...cell,
		boxes: restOf(cell.boxes, counts[at] ?? 0),
	}));
	const of = row.part?.of ?? row;
	const start = { ...row, cells: upper, part: { of, isFirst: row.part?.isFirst ?? true } };
	if (lower.every(({ boxes }) => boxes.length === 0)) {
		return { first: { ...start, height: room }, rest: undefined };
	}
	const rest = { ...row, skip: 0, cells: lower, height: heightOf(lower) };
	return {
		first: { ...start, height: heightOf(upper) },
		rest: { ...rest, part: { of, isFirst: false } },
	};
}

/** Breaks a row that is higher than a page has room for, each cell keeping one line at least so that it ends somewhere. */
export function cutRow(row: RowBox, room: number): BrokenRow {
	return brokenAt(row, room, (cell) => {
		const count = countKept(cell, room) || countFitting(cell, room);
		return Math.max(count, Math.min(1, cell.boxes.length));
	});
}

/** Breaks a row where the room on a page ends, or returns undefined for one that goes to the next page whole: where it is set to, holds turned text, or a cell has no room for its first line. */
export function breakRow(row: RowBox, room: number): BrokenRow | undefined {
	const filled = row.cells.filter(({ boxes }) => boxes.length > 0);
	const isLevel = filled.every(({ frame }) => frame.direction === "horizontal");
	if (row.frame.rows[row.row]?.staysWhole || !isLevel) return undefined;
	if (filled.some((cell) => countKept(cell, room) === 0)) return undefined;
	const broken = brokenAt(row, room, (cell) => countKept(cell, room));
	return broken.rest && broken;
}
