import type { Column } from "./columns.ts";
import type { PlacedBox } from "./flow.ts";

/** A line down the middle of the space between two columns, in points from the page's top-left corner. */
export interface ColumnLine {
	readonly left: number;
	readonly top: number;
	readonly height: number;
}

/** A column of a page with the lines and rows in it, which stand from its top on. */
interface FilledColumn {
	readonly top: number;
	readonly boxes: readonly PlacedBox[];
}

function bottomOf({ top, boxes }: FilledColumn): number {
	const last = boxes.at(-1);
	return last === undefined ? top : top + last.top + last.box.height;
}

/** The lines between the columns of a section on a page, as long as the text in the longest, `margin` being where the first column starts. */
export function columnLines(
	columns: readonly Column[],
	filled: readonly FilledColumn[],
	margin: number,
): ColumnLine[] {
	const top = Math.min(...filled.map((each) => each.top));
	const height = Math.max(...filled.map(bottomOf)) - top;
	if (!(height > 0)) return [];
	return columns.slice(0, -1).map(({ left, width, spacing }) => ({
		left: margin + left + width + spacing / 2,
		top,
		height,
	}));
}
