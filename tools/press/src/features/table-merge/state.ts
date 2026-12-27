import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import { changeTable, hasNoTable, tableCommand } from "../../model/change-table.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { acceptDialog, type CommandState, commandActions } from "../../model/command-actions.ts";
import { selection } from "../../model/document.ts";
import { cellsMerged, cellsSplit, tableSplit } from "../../model/edit-table.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { Parts } from "../../model/split-cells.ts";
import { countArgument, MOST_COLUMNS, MOST_ROWS } from "../../model/table-limits.ts";
import { t } from "../../text.ts";

const MERGE = "table.merge-cells";
const SPLIT_CELLS = "table.split-cells";
const SPLIT_TABLE = "table.split";

/** What the Split Cells dialog sets. */
export interface SplitSettings extends Parts {
	/** Whether the selected cells become one before that is split. */
	readonly merge: boolean;
}

/** Whether the Split Cells dialog is open. */
const [isSplitting, setSplitting] = createSignal(false);

export { isSplitting };

/** Whether two or more cells are selected, which one can be made of. */
export function hasSeveralCells(): boolean {
	const selected = selection();
	return selected.kind === "cells" && selected.cells.length > 1;
}

/** The settings that arguments give, those left out as the dialog opens with them. */
function splitSettings(args: Arguments): SplitSettings {
	const isMerged = optionalFlag(args, "merge") ?? true;
	return {
		columns: countArgument(args.columns, 2, MOST_COLUMNS),
		rows: countArgument(args.rows, 1, MOST_ROWS),
		merge: isMerged && hasSeveralCells(),
	};
}

/** What the Split Cells dialog opens with. */
export function openedSplit(): SplitSettings {
	return splitSettings({});
}

const mergeSelected: Command = {
	...tableCommand(() => t("table-merge.merge-cells"), cellsMerged),
	disabled: () => hasNoTable() || !hasSeveralCells(),
};

const splitSelected: Command = {
	run(args) {
		const { merge, ...parts } = splitSettings(args);
		changeTable(
			() => t("table-merge.split-cells"),
			(target) => cellsSplit(target, parts, merge),
		);
	},
	disabled: hasNoTable,
	dialog: (typed) => ({ ...splitSettings(typed) }),
};

export const commands: Commands = {
	[MERGE]: mergeSelected,
	[SPLIT_CELLS]: splitSelected,
	[SPLIT_TABLE]: tableCommand(() => t("table-merge.split-table"), tableSplit),
};

/** Closes the Split Cells dialog. */
export function closeSplitCells(): void {
	setSplitting(false);
}

/** Splits the cells as the dialog says and closes it. On a problem it stays open and shows that. */
export function acceptSplit(session: HeadlessSession, settings: SplitSettings): Promise<void> {
	return acceptDialog(session, SPLIT_CELLS, { ...settings }, closeSplitCells);
}

/** The items of the Table menu that merge and split, the one of them that a right-click offers, and the action of the keys. */
export function tableMergeActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const merge = plain(MERGE, t("table-merge.merge-cells"));
	const splitTable = plain(SPLIT_TABLE, t("table-merge.split-table"), "Ctrl+Shift+Enter");
	const openSplit: MenuAction = {
		label: t("table-merge.split-cells"),
		disabled: state.disabled.includes(SPLIT_CELLS),
		run: () => setSplitting(true),
	};
	return {
		menu: [merge, openSplit, splitTable],
		context: [merge.disabled ? openSplit : merge],
		keys: { splitTable },
	};
}
