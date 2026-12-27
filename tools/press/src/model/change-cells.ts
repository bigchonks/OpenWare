import { changeWithin, type ParagraphChange } from "./change-paragraphs.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import { cellsIn, keepingSelection } from "./size-table.ts";
import type { TableCell } from "./stories.ts";

/** The cells that a command is for: the selected ones or the cursor's, without those that only go on a merged one. */
export function chosenCells({ table, area }: TableTarget): TableCell[] {
	return cellsIn(table, area)
		.map(({ cell }) => cell)
		.filter(({ continues }) => !continues);
}

/** Changes the selected cells or the cursor's, all the parts of merged ones too. */
export function cellsChanged(
	target: TableTarget,
	change: (cell: TableCell) => ParagraphChange,
): Change {
	const { table, area } = target;
	const changes = cellsIn(table, area).map(({ cell }) => [cell.element, change(cell)] as const);
	return keepingSelection(target, changeWithin(table.element, new Map(changes)));
}
