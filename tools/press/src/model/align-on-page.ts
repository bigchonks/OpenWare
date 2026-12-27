import { blockOf, type PlacedBox } from "./flow.ts";
import type { VerticalAlignment } from "./sections.ts";

/** What stands at a height of a column, from its top. */
interface Placed {
	readonly top: number;
}

/** A column of a page with its text, and the endnotes after that with the line above them. */
interface FilledColumn extends Placed {
	readonly boxes: PlacedBox[];
	readonly endnotes: { readonly boxes: PlacedBox[] }[];
	readonly rules: Placed[];
}

/** The share of the room left on a page that goes above its text. */
const SHARES = { Top: 0, Centre: 0.5, Bottom: 1 } as const;

/** The least room that text is moved for, which is more than rounding makes. */
const LEAST_ROOM = 0.01;

function endOf({ top, boxes, endnotes }: FilledColumn): number {
	const last = endnotes.at(-1)?.boxes.at(-1) ?? boxes.at(-1);
	return last === undefined ? top : top + last.top + last.box.height;
}

function movedDown<Item extends Placed>(items: readonly Item[], by: number): Item[] {
	return items.map((item) => ({ ...item, top: item.top + by }));
}

/** How many paragraphs and tables start in a column below its first one, up to each of its lines and rows. */
function startsBefore({ boxes }: FilledColumn): number[] {
	let count = 0;
	return boxes.map(({ box }, at) => {
		const before = boxes[at - 1];
		if (before !== undefined && blockOf(before.box) !== blockOf(box)) count += 1;
		return count;
	});
}

/** A column with `space` more between its paragraphs. */
function spreadColumn<Column extends FilledColumn>(column: Column, space: number): Column {
	const starts = startsBefore(column);
	const end = (starts.at(-1) ?? 0) * space;
	return {
		...column,
		boxes: column.boxes.map((each, at) => ({
			...each,
			top: each.top + (starts[at] ?? 0) * space,
		})),
		endnotes: column.endnotes.map((note) => ({ ...note, boxes: movedDown(note.boxes, end) })),
		rules: movedDown(column.rules, end),
	};
}

/** The columns with `room` shared out between their paragraphs and between the bands. */
function justified<Column extends FilledColumn>(
	bands: readonly (readonly Column[])[],
	room: number,
): Column[] {
	const counts = bands.map((band) =>
		Math.max(...band.map((column) => startsBefore(column).at(-1) ?? 0)),
	);
	const spaces = counts.reduce((sum, count) => sum + count, bands.length - 1);
	if (spaces === 0) return bands.flat();
	const space = room / spaces;
	let passed = 0;
	return bands.flatMap((band, at) => {
		const above = passed * space;
		passed += (counts[at] ?? 0) + 1;
		return movedDown(band, above).map((column) => spreadColumn(column, space));
	});
}

/** The columns of a page, given in the bands they stand side by side in, with their text aligned between the top margin and `floor`, where the room for it ends. */
export function alignOnPage<Column extends FilledColumn>(
	bands: readonly (readonly Column[])[],
	alignment: VerticalAlignment,
	floor: number,
): Column[] {
	const columns = bands.flat();
	const room = floor - Math.max(...columns.map(endOf));
	if (alignment === "Top" || columns.length === 0 || room < LEAST_ROOM) return columns;
	if (alignment === "Justified") return justified(bands, room);
	return movedDown(columns, room * SHARES[alignment]);
}
