import type { Command } from "./command.ts";
import { applyEdit, isReadOnly } from "./document.ts";
import { type TableTarget, tableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import { cursorCell } from "./table-cells.ts";

/** Whether no table can be changed where the cursor is: outside tables, and while Viewing. */
export function hasNoTable(): boolean {
	return isReadOnly() || cursorCell() === undefined;
}

/** Changes the table with the cursor as one step, which the Undo list calls `name`. */
export function changeTable(name: () => string, change: (target: TableTarget) => Change): void {
	const target = hasNoTable() ? undefined : tableTarget();
	if (target === undefined) return;
	applyEdit({ ...change(target), name: name(), repeat: () => changeTable(name, change) });
}

/** A command that takes no arguments. */
export function tableCommand(name: () => string, change: (target: TableTarget) => Change): Command {
	return { run: () => changeTable(name, change), disabled: hasNoTable };
}
