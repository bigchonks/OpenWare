import type { PressCellIn } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import type { Change } from "./edit-text.ts";
import type { OpenDocument } from "./open-document.ts";
import { tableAround } from "./places.ts";
import type { CellSelection, TextSelection } from "./selection.ts";
import { areMerged, rowsSorted } from "./sort-rows.ts";

/** Text in a cell or whole cells, and which way their rows go: down, or with -1 up. */
interface RowMove {
	readonly selected: (TextSelection & { readonly in: PressCellIn }) | CellSelection;
	readonly step: 1 | -1;
}

/** What was selected in rows that have moved. */
function shifted({ selected, step }: RowMove): TextSelection | CellSelection {
	const moved = (cell: PressCellIn): PressCellIn => ({ ...cell, row: cell.row + step });
	if (selected.kind === "text") {
		const others = selected.others?.map((range) => ({ ...range, in: moved(selected.in) }));
		return { ...selected, in: moved(selected.in), ...(others && { others }) };
	}
	const { cells, anchor, head } = selected;
	return { ...selected, cells: cells.map(moved), anchor: moved(anchor), head: moved(head) };
}

/** The order of some rows once the first or the last of them has gone to the other end. */
function orderAfter(count: number, step: 1 | -1): number[] {
	const rows = Array.from({ length: count }, (_, index) => index);
	return step === 1 ? [count - 1, ...rows.slice(0, -1)] : [...rows.slice(1), 0];
}

/** Moves the rows that are selected, or that of the cursor, past the one next to them. Undefined at the end of the table. */
export function rowsMoved(document: OpenDocument, move: RowMove): Change | undefined {
	const { selected, step } = move;
	const cells = selected.kind === "cells" ? selected.cells : [selected.in];
	const [first] = cells;
	if (first === undefined) return undefined;
	const table = tableAround(document, first);
	const rows = cells.map(({ row }) => row - 1);
	const top = Math.min(...rows) - (step === -1 ? 1 : 0);
	const bottom = Math.max(...rows) + (step === 1 ? 1 : 0);
	if (top < 0 || bottom >= table.rows.length) return undefined;
	if (areMerged(table, top, bottom)) throw new Error(t("problem.move-merged"));
	const source = { kind: "rows", table, top, bottom, selected: undefined } as const;
	const order = orderAfter(bottom - top + 1, step);
	const { pack } = rowsSorted(document, source, { top, order, isColumnOnly: false, selected });
	return { pack, selection: shifted(move) };
}
