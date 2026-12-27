import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import {
	CELL_ALIGNMENTS,
	type CellAlignment,
	cellsAligned,
	shownAlignment,
} from "../../model/align-cells.ts";
import { choice, numberWithin, optionalFlag, requiredChoice } from "../../model/arguments.ts";
import { readCellDirection, withCellDirection } from "../../model/cell-direction.ts";
import { type CellSettings, cellSettings, cellSettingsChanged } from "../../model/cell-settings.ts";
import { cellsChanged, chosenCells } from "../../model/change-cells.ts";
import { changeProperties } from "../../model/change-paragraphs.ts";
import { changeTable, hasNoTable } from "../../model/change-table.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { acceptDialog, type CommandState, runCommand } from "../../model/command-actions.ts";
import { type TableTarget, tableTarget } from "../../model/edit-table.ts";
import type { Change } from "../../model/edit-text.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { MOST_WIDTH, SHOWN_WIDTHS } from "../../model/table-limits.ts";
import {
	type SettingsChange,
	type TableSettings,
	tableSettings,
	tableSettingsChanged,
} from "../../model/table-settings.ts";
import { TEXT_DIRECTIONS, type TextDirection } from "../../model/text-body.ts";
import { t } from "../../text.ts";

const ALIGN = "table.align-cells";
const DIRECTION = "table.text-direction";
const TABLE_OPTIONS = "table.options";
const CELL_OPTIONS = "table.cell-options";

/** The least and the most points that a margin and the spacing between cells can be, and the most of each in centimetres as Press gives them. */
export const MARGIN_RANGE = [0, MOST_WIDTH] as const;
export const SPACING_RANGE = [0, 264] as const;
const MOST_SPACING_SHOWN = 9.31;

/** The dialog that is open, or null. */
const [optionsDialog, setOptionsDialog] = createSignal<"table" | "cell" | null>(null);

export { optionsDialog };

// Arguments

/** The margins that arguments give. */
function marginArguments(args: Arguments) {
	const problem = t("problem.measurement-between", { ...SHOWN_WIDTHS, least: 0 });
	const margin = (side: string) => numberWithin(args[side], MARGIN_RANGE, problem);
	return {
		top: margin("top"),
		bottom: margin("bottom"),
		left: margin("left"),
		right: margin("right"),
	};
}

function tableArguments(args: Arguments): SettingsChange<TableSettings> {
	const problem = t("problem.measurement-between", { least: 0, most: MOST_SPACING_SHOWN });
	return {
		...marginArguments(args),
		allowSpacing: optionalFlag(args, "allowSpacing"),
		spacing: numberWithin(args.spacing, SPACING_RANGE, problem),
		resizeToFit: optionalFlag(args, "resizeToFit"),
	};
}

function cellArguments(args: Arguments): SettingsChange<CellSettings> {
	return {
		...marginArguments(args),
		sameAsTable: optionalFlag(args, "sameAsTable"),
		wrapText: optionalFlag(args, "wrapText"),
		fitText: optionalFlag(args, "fitText"),
	};
}

/** The settings of a change that it does give. */
function given<Settings>(change: SettingsChange<Settings>): Partial<Settings> {
	const kept = Object.entries(change).filter(([, value]) => value !== undefined);
	return Object.fromEntries(kept) as Partial<Settings>;
}

function isEmpty(change: SettingsChange<object>): boolean {
	return Object.keys(given(change)).length === 0;
}

// What the dialogs and menus show

function targetTable(): TableTarget {
	const target = tableTarget();
	if (target === undefined) throw new Error(t("problem.not-in-table"));
	return target;
}

/** What the Table Options dialog shows once some settings are typed in it. */
export function shownTableSettings(typed: SettingsChange<TableSettings>): TableSettings {
	const { table, document } = targetTable();
	return { ...tableSettings(table, document.looks), ...given(typed) };
}

/** Whether typed settings leave a cell the margins of its table, which typing one does not, or undefined where they tell nothing of it. */
function asTable(typed: SettingsChange<CellSettings>): boolean | undefined {
	const { top, bottom, left, right, sameAsTable } = typed;
	const isTyped = [top, bottom, left, right].some((margin) => margin !== undefined);
	return isTyped ? false : sameAsTable;
}

/** What the Cell Options dialog shows once some settings are typed in it. */
export function shownCellSettings(typed: SettingsChange<CellSettings>): CellSettings {
	const sameAsTable = asTable(typed);
	const opened = cellSettings(targetTable(), sameAsTable);
	return { ...opened, ...given(typed), sameAsTable: sameAsTable ?? opened.sameAsTable };
}

/** The way that the text of every chosen cell is turned, or undefined where they differ. */
function shownDirection(target: TableTarget): TextDirection | undefined {
	const [first, ...others] = chosenCells(target).map(({ element }) => readCellDirection(element));
	return others.every((each) => each === first) ? first : undefined;
}

// Commands

function alignCells(args: Arguments): void {
	const alignment = requiredChoice(args, "align", CELL_ALIGNMENTS);
	changeTable(
		() => t("table-alignment.menu"),
		(target) => cellsAligned(target, alignment),
	);
}

/** The way after the one that the first of the chosen cells has. */
function nextDirection(target: TableTarget): TextDirection {
	const [cell] = chosenCells(target);
	const present = cell === undefined ? "horizontal" : readCellDirection(cell.element);
	const next = TEXT_DIRECTIONS.indexOf(present) + 1;
	return TEXT_DIRECTIONS[next] ?? "horizontal";
}

function turnCells(args: Arguments): void {
	const asked = choice(args, "direction", { choices: TEXT_DIRECTIONS, usual: undefined });
	changeTable(
		() => t("text-boxes.direction"),
		(target) => {
			const direction = asked ?? nextDirection(target);
			return cellsChanged(
				target,
				() => (cell) =>
					changeProperties(cell, (own) => withCellDirection(own, direction), "w:tcPr"),
			);
		},
	);
}

/** What a dialog's command needs to know of its settings. */
interface OptionsKind<Settings extends object> {
	name(): string;
	read(args: Arguments): SettingsChange<Settings>;
	change(target: TableTarget, change: SettingsChange<Settings>): Change;
	show(typed: SettingsChange<Settings>): Arguments;
}

/** The command of a dialog that sets options of the table with the cursor or of its cells. */
function optionsCommand<Settings extends object>(kind: OptionsKind<Settings>): Command {
	return {
		run(args) {
			const change = kind.read(args);
			if (isEmpty(change)) return;
			changeTable(kind.name, (target) => kind.change(target, change));
		},
		disabled: hasNoTable,
		dialog: (typed) => kind.show(kind.read(typed)),
	};
}

const setTableOptions = optionsCommand<TableSettings>({
	name: () => t("table-alignment.table-options"),
	read: tableArguments,
	change: tableSettingsChanged,
	show: (typed) => ({ ...shownTableSettings(typed) }),
});

const setCellOptions = optionsCommand<CellSettings>({
	name: () => t("table-alignment.cell-options"),
	read: cellArguments,
	change: cellSettingsChanged,
	show: (typed) => ({ ...shownCellSettings(typed) }),
});

export const commands: Commands = {
	[ALIGN]: { run: alignCells, disabled: hasNoTable },
	[DIRECTION]: { run: turnCells, disabled: hasNoTable },
	[TABLE_OPTIONS]: setTableOptions,
	[CELL_OPTIONS]: setCellOptions,
};

// The interface

export function closeOptions(): void {
	setOptionsDialog(null);
}

/** Sets what was typed in the Table Options dialog and closes it. On a problem it stays open and shows that. */
export function acceptTableOptions(
	session: HeadlessSession,
	typed: Partial<TableSettings>,
): Promise<void> {
	return acceptDialog(session, TABLE_OPTIONS, typed, closeOptions);
}

/** Sets what was typed in the Cell Options dialog and closes it: all four margins once one of them is the cell's own. */
export function acceptCellOptions(
	session: HeadlessSession,
	typed: Partial<CellSettings>,
): Promise<void> {
	const { wrapText, fitText } = typed;
	const { top, bottom, left, right } = shownCellSettings(typed);
	const isOwn = asTable(typed) === false;
	const margins = isOwn ? { top, bottom, left, right } : given({ sameAsTable: asTable(typed) });
	return acceptDialog(
		session,
		CELL_OPTIONS,
		{ ...margins, ...given({ wrapText, fitText }) },
		closeOptions,
	);
}

/** The items of the Table menu that place and turn the text of cells and set the room round it. */
export function cellAlignmentActions(session: HeadlessSession, state: CommandState) {
	const disabled = state.disabled.includes(ALIGN);
	const target = disabled ? undefined : tableTarget();
	/** An item with a submenu of choices, `chosen` being the one that is on. */
	const choosing = <Choice extends string>(
		label: string,
		names: readonly (readonly [Choice, string])[],
		{ chosen, choose }: { chosen: Choice | undefined; choose: (each: Choice) => void },
	): MenuAction => ({
		label,
		disabled,
		submenu: names.map(([each, name]) => ({
			label: name,
			disabled,
			checked: each === chosen,
			isChoice: true,
			run: () => choose(each),
		})),
	});
	const opening = (label: string, dialog: "table" | "cell"): MenuAction => ({
		label,
		disabled,
		run: () => setOptionsDialog(dialog),
	});
	const alignments = CELL_ALIGNMENTS.map((each): [CellAlignment, string] => [
		each,
		t(`table-alignment.${each}`),
	]);
	const directions = TEXT_DIRECTIONS.map((each): [TextDirection, string] => [
		each,
		t(`text-boxes.${each}`),
	]);
	return {
		menu: [
			choosing(t("table-alignment.menu"), alignments, {
				chosen: target && shownAlignment(target),
				choose: (align) => void runCommand(session, ALIGN, { align }),
			}),
			choosing(t("text-boxes.direction"), directions, {
				chosen: target && shownDirection(target),
				choose: (direction) => void runCommand(session, DIRECTION, { direction }),
			}),
			opening(t("table-alignment.cell-margins"), "table"),
			// Until Table Properties has a Cell tab whose Options button opens it.
			opening(t("table-alignment.cell-options"), "cell"),
		],
	};
}
