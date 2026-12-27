import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { numberWithin, requiredChoice } from "../../model/arguments.ts";
import { changeTable, hasNoTable } from "../../model/change-table.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { type TableTarget, tableTarget } from "../../model/edit-table.ts";
import type { Change } from "../../model/edit-text.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { tableAround } from "../../model/places.ts";
import {
	type CellSize,
	cellsSized,
	columnsDistributed,
	laidOutTable,
	rowsDistributed,
	shownSize,
	tableFitted,
} from "../../model/size-table.ts";
import { cursorCell } from "../../model/table-cells.ts";
import { LEAST_WIDTH, MOST_WIDTH, SHOWN_WIDTHS } from "../../model/table-limits.ts";
import { AUTOFITS, type AutoFit } from "../../model/table-widths.ts";
import { t } from "../../text.ts";

const CELL_SIZE = "table.cell-size";
const AUTOFIT = "table.autofit";
const DISTRIBUTE_ROWS = "table.distribute-rows";
const DISTRIBUTE_COLUMNS = "table.distribute-columns";

/** The least and the most points that a row and a column can be set to. */
export const SIZE_RANGES = {
	height: [0, MOST_WIDTH],
	width: [LEAST_WIDTH, MOST_WIDTH],
} as const;

/** The items of the AutoFit menu, in its order. */
const FITTING: readonly AutoFit[] = ["contents", "window", "fixed"];

/** What the Cell Size dialog shows, null for a box that is blank. */
export type ShownSize = Readonly<Record<keyof CellSize, number | null>>;

/** Whether the Cell Size dialog is open. */
const [isSizingCells, setSizingCells] = createSignal(false);

export { isSizingCells };

/** How the table with the cursor is laid out, or undefined outside tables and in one too deep in others for that. */
function cursorLayout() {
	const where = cursorCell();
	return where && laidOutTable(tableAround(currentDocument(), where));
}

function hasNoSizes(): boolean {
	return hasNoTable() || cursorLayout() === undefined;
}

/** The sizes that arguments give. */
function sizeArguments({ height, width }: Arguments): CellSize {
	const heightProblem = t("problem.measurement-between", { ...SHOWN_WIDTHS, least: 0 });
	const widthProblem = t("problem.measurement-between", SHOWN_WIDTHS);
	return {
		height: numberWithin(height, SIZE_RANGES.height, heightProblem),
		width: numberWithin(width, SIZE_RANGES.width, widthProblem),
	};
}

/** What the Cell Size dialog opens with. */
export function openedSize(): ShownSize {
	const target = hasNoSizes() ? undefined : tableTarget();
	return target === undefined ? { height: null, width: null } : shownSize(target);
}

const setCellSize: Command = {
	run(args) {
		const size = sizeArguments(args);
		if (size.height === undefined && size.width === undefined) return;
		changeTable(
			() => t("table-size.cell-size"),
			(target) => cellsSized(target, size),
		);
	},
	disabled: hasNoSizes,
	dialog(typed) {
		const { height, width } = sizeArguments(typed);
		const opened = openedSize();
		return { height: height ?? opened.height, width: width ?? opened.width };
	},
};

const fitTable: Command = {
	run(args) {
		const autofit = requiredChoice(args, "to", AUTOFITS);
		changeTable(
			() => t(`table-size.${autofit}`),
			(target) => tableFitted(target, autofit),
		);
	},
	disabled: hasNoSizes,
};

/** A command that shares out the sizes of rows or columns. */
function distributing(name: () => string, change: (target: TableTarget) => Change): Command {
	return { run: () => changeTable(name, change), disabled: hasNoSizes };
}

export const commands: Commands = {
	[CELL_SIZE]: setCellSize,
	[AUTOFIT]: fitTable,
	[DISTRIBUTE_ROWS]: distributing(() => t("table-size.distribute-rows"), rowsDistributed),
	[DISTRIBUTE_COLUMNS]: distributing(() => t("table-size.distribute-columns"), columnsDistributed),
};

/** Closes the Cell Size dialog. */
export function closeCellSize(): void {
	setSizingCells(false);
}

/** Sets the sizes typed in the dialog and closes it. One that was not typed, or is blank, stays. */
export function acceptCellSize(session: HeadlessSession, typed: Partial<ShownSize>): Promise<void> {
	const given = Object.entries(typed).filter(([, length]) => Number.isFinite(length));
	return acceptDialog(session, CELL_SIZE, Object.fromEntries(given), closeCellSize);
}

/** The items of the Table menu that size a table and its cells, and those that a right-click offers. */
export function tableSizeActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(AUTOFIT);
	const present = disabled ? undefined : cursorLayout()?.frame.autofit;
	const openSize: MenuAction = {
		label: t("table-size.cell-size"),
		disabled: state.disabled.includes(CELL_SIZE),
		run: () => setSizingCells(true),
	};
	const fitting: MenuAction = {
		label: t("table-size.autofit"),
		disabled,
		submenu: FITTING.map((to) => ({
			label: t(`table-size.${to}`),
			disabled,
			checked: to === present,
			isChoice: true,
			run: () => void runCommand(session, AUTOFIT, { to }),
		})),
	};
	return {
		menu: [
			openSize,
			fitting,
			plain(DISTRIBUTE_ROWS, t("table-size.distribute-rows")),
			plain(DISTRIBUTE_COLUMNS, t("table-size.distribute-columns")),
		],
		context: [
			plain(DISTRIBUTE_ROWS, t("table-size.distribute-rows-evenly")),
			plain(DISTRIBUTE_COLUMNS, t("table-size.distribute-columns-evenly")),
		],
	};
}
