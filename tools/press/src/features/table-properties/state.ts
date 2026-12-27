import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { acceptTabs } from "../../model/accept-tabs.ts";
import { choice, numberWithin, optionalFlag, optionalText } from "../../model/arguments.ts";
import { changeTable, hasNoTable } from "../../model/change-table.ts";
import { tablePropertiesChanged } from "../../model/change-table-properties.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import type { CommandState } from "../../model/command-actions.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { type TableTarget, tableTarget } from "../../model/edit-table.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type Line, nextCell } from "../../model/next-table-cell.ts";
import { widthArgument } from "../../model/preferred-width.ts";
import { laidOutTable } from "../../model/size-table.ts";
import { MOST_WIDTH, SHOWN_WIDTHS } from "../../model/table-limits.ts";
import {
	changedPlace,
	FROM_ACROSS,
	FROM_DOWN,
	type PlaceChange,
	SIDES_ACROSS,
	SIDES_DOWN,
	type TablePlace,
	tablePlaced,
} from "../../model/table-place.ts";
import {
	CELL_ANCHORS,
	drawnWidths,
	HEIGHT_RULES,
	type PropertiesChange,
	readTableProperties,
	TABLE_ALIGNMENTS,
	TABLE_WRAPPINGS,
	type TableProperties,
} from "../../model/table-properties.ts";
import { given } from "../../model/table-settings.ts";
import { t } from "../../text.ts";

const PROPERTIES = "table.properties";
const POSITIONING = "table.positioning";
const SELECT = "table.select";

/** The least and the most points that a table can be moved by, and that text can stay away from it or a row be high. */
export const MOVE_RANGE = [-MOST_WIDTH, MOST_WIDTH] as const;
export const DISTANCE_RANGE = [0, MOST_WIDTH] as const;

const [isOpen, setIsOpen] = createSignal(false);

export { isOpen as isSettingTable };

// Arguments

/** A length that an argument gives, of either sign. */
function moveArgument(value: unknown): number | undefined {
	const range = { least: -SHOWN_WIDTHS.most, most: SHOWN_WIDTHS.most };
	return numberWithin(value, MOVE_RANGE, t("problem.measurement-between", range));
}

/** A length that an argument gives, of 0 or more. */
function distanceArgument(value: unknown): number | undefined {
	const problem = t("problem.measurement-between", { ...SHOWN_WIDTHS, least: 0 });
	return numberWithin(value, DISTANCE_RANGE, problem);
}

/** Text that an argument gives, without what a file cannot hold. */
function textArgument(args: Arguments, name: string): string | undefined {
	const text = optionalText(args, name);
	return text === undefined ? undefined : cleanText(text).replace(/[\v\f]/g, "\n");
}

function propertyArguments(args: Arguments): PropertiesChange {
	const { rowHeight } = args;
	return {
		preferredWidth: widthArgument(args.preferredWidth),
		alignment: choice(args, "alignment", { choices: TABLE_ALIGNMENTS, usual: undefined }),
		indent: moveArgument(args.indent),
		wrapping: choice(args, "wrapping", { choices: TABLE_WRAPPINGS, usual: undefined }),
		rowHeight: rowHeight === "none" ? rowHeight : distanceArgument(rowHeight),
		heightRule: choice(args, "heightRule", { choices: HEIGHT_RULES, usual: undefined }),
		breakAcrossPages: optionalFlag(args, "breakAcrossPages"),
		repeatHeader: optionalFlag(args, "repeatHeader"),
		columnWidth: widthArgument(args.columnWidth),
		cellWidth: widthArgument(args.cellWidth),
		verticalAlign: choice(args, "verticalAlign", { choices: CELL_ANCHORS, usual: undefined }),
		title: textArgument(args, "title")?.replaceAll("\n", " "),
		description: textArgument(args, "description"),
	};
}

function placeArguments(args: Arguments): PlaceChange {
	return {
		horizontal: choice(args, "horizontal", { choices: SIDES_ACROSS, usual: undefined }),
		left: moveArgument(args.left),
		horizontalFrom: choice(args, "horizontalFrom", { choices: FROM_ACROSS, usual: undefined }),
		vertical: moveArgument(args.vertical),
		verticalAlign: choice(args, "verticalAlign", { choices: SIDES_DOWN, usual: undefined }),
		verticalFrom: choice(args, "verticalFrom", { choices: FROM_DOWN, usual: undefined }),
		fromTop: distanceArgument(args.fromTop),
		fromBottom: distanceArgument(args.fromBottom),
		fromLeft: distanceArgument(args.fromLeft),
		fromRight: distanceArgument(args.fromRight),
		moveWithText: optionalFlag(args, "moveWithText"),
		allowOverlap: optionalFlag(args, "allowOverlap"),
	};
}

// What the dialogs show

function targetTable(): TableTarget {
	const target = tableTarget();
	if (target === undefined) throw new Error(t("problem.not-in-table"));
	return target;
}

/** What the Table Properties dialog shows once some properties are typed in it. */
export function shownProperties(typed: PropertiesChange): TableProperties {
	return { ...readTableProperties(targetTable()), ...given(typed) };
}

/** What the Table Positioning dialog shows once some of a place is typed in it. */
export function shownPlace(typed: PlaceChange): TablePlace {
	return changedPlace(targetTable(), typed);
}

/** How wide the table and the first of the selected columns and cells are drawn, and what a share of each is a share of. */
export function shownWidths() {
	return drawnWidths(targetTable());
}

/** Whether the selected rows are ones that can repeat: row 1 and those selected with it. */
export function canRepeat(): boolean {
	return tableTarget()?.area.top === 0;
}

/** How high the first of the selected rows is drawn, in points. */
export function drawnHeight(): number {
	const { table, area } = targetTable();
	return laidOutTable(table)?.heights[area.top]?.height ?? 0;
}

// Commands

const setProperties: Command = {
	run(args) {
		const change = propertyArguments(args);
		if (Object.keys(given(change)).length === 0) return;
		changeTable(
			() => t("table-properties.title"),
			(target) => {
				const isBelow = target.area.top > 0;
				if (change.repeatHeader && isBelow) throw new Error(t("problem.header-rows"));
				return tablePropertiesChanged(target, change);
			},
		);
	},
	disabled: hasNoTable,
	dialog: (typed) => ({ ...shownProperties(propertyArguments(typed)) }),
};

const setPlace: Command = {
	run(args) {
		const change = placeArguments(args);
		changeTable(
			() => t("table-positioning.title"),
			(target) => tablePlaced(target, change),
		);
	},
	disabled: hasNoTable,
	dialog: (typed) => ({ ...shownPlace(placeArguments(typed)) }),
};

export const commands: Commands = { [PROPERTIES]: setProperties, [POSITIONING]: setPlace };

// The interface

/** What each tab of the Table Properties dialog is given. */
export interface TabProps {
	/** The properties as they are, with what is typed so far. */
	readonly shown: TableProperties;
	readonly onType: (typed: PropertiesChange) => void;
}

export function closeProperties(): void {
	setIsOpen(false);
}

/** Sets what was typed in Table Properties and in its Table Positioning as one step, and closes it. On a problem it stays open and shows that. */
export function acceptProperties(
	session: HeadlessSession,
	typed: PropertiesChange,
	place: PlaceChange,
): Promise<void> {
	const commands = [[PROPERTIES, given(typed)] as const, [POSITIONING, given(place)] as const];
	return acceptTabs(session, commands, closeProperties);
}

/** The number of the first of the selected rows or columns, from 1. */
export function shownNumber(line: Line): number {
	const { area } = targetTable();
	return 1 + (line === "row" ? area.top : area.left);
}

/** Whether there is a row or a column before the selected ones, or after them. */
export function hasNext(line: Line, step: 1 | -1): boolean {
	return nextCell(targetTable(), line, step) !== undefined;
}

/** Sets what was typed for the selected rows or columns, selects the one before or after them, and tells whether it did. */
export async function turnToNext(
	session: HeadlessSession,
	typed: PropertiesChange,
	{ line, step }: { readonly line: Line; readonly step: 1 | -1 },
): Promise<boolean> {
	try {
		await session.run(PROPERTIES, given(typed));
		const cell = nextCell(targetTable(), line, step);
		if (cell !== undefined) await session.run(SELECT, { what: line, ...cell });
		return true;
	} catch {
		// The dialog shows the problem that the session's state now holds.
		return false;
	}
}

/** The item at the end of the Table menu that opens the dialog. */
export function tablePropertiesAction(state: CommandState): MenuAction {
	return {
		label: t("table-properties.title"),
		disabled: state.disabled.includes(PROPERTIES),
		run: () => setIsOpen(true),
	};
}
