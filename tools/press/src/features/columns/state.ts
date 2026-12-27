import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import {
	APPLIED_TO,
	type AppliedTo,
	hasSelectedText,
	type SetupTarget,
	selectedTarget,
	targetOf,
} from "../../model/apply-to.ts";
import {
	choice,
	numberWithin,
	optionalFlag,
	optionalSettings,
	requiredChoice,
} from "../../model/arguments.ts";
import { hasNoBreakPlace } from "../../model/break-place.ts";
import { MOST_TEXT_COLUMNS, USUAL_SPACING, withColumns } from "../../model/columns.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { acceptDialog, type CommandState, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import { changeSections, withStart } from "../../model/edit-sections.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type Section, textWidthOf } from "../../model/sections.ts";
import { selectedSections } from "../../model/selected-sections.ts";
import { t } from "../../text.ts";
import { type ColumnWidth, equalColumns } from "./logic/equal-columns.ts";
import { fittedColumns } from "./logic/fitted-columns.ts";
import { mostColumns } from "./logic/most-columns.ts";
import { type Preset, presetColumns } from "./logic/preset-columns.ts";
import { presetOf } from "./logic/preset-of.ts";
import { retypedColumns, type TypedColumn } from "./logic/retyped-columns.ts";

const COLUMNS = "layout.columns";
const CUSTOM = "layout.custom-columns";

const PRESETS: readonly Preset[] = ["One", "Two", "Three", "Left", "Right"];

/** The w:type of a section that starts in a new column, and of one that goes on below the one before. */
const NEW_COLUMN = "nextColumn";
const CONTINUOUS = "continuous";

/** The narrowest a column may be when there are several, in points. */
const LEAST_WIDTH = 36;

/** How far below that a width may be from rounding alone. */
const ROUNDING = 0.01;

/** The least and most points that a width or a space may have. */
export const LENGTHS = [0, 1584] as const;

/** How the text of a section is set in columns. */
interface ColumnLook {
	readonly count: number;
	/** Whether every column and every space is as wide as the others. */
	readonly equalWidth: boolean;
	/** The space between equal columns, in points. */
	readonly spacing: number;
	readonly columns: readonly ColumnWidth[];
	readonly lineBetween: boolean;
}

/** What the Columns dialog sets. */
export interface ColumnSettings extends ColumnLook {
	readonly applyTo: AppliedTo;
	/** Whether the section that starts at the cursor starts a column too. */
	readonly startNewColumn: boolean;
}

/** The width of the text of the first section that the selection touches, in points. */
function columnRoom(): number {
	const [section] = selectedSections();
	return section === undefined ? 0 : textWidthOf(section);
}

/** What the dialog can be applied to now. */
export function appliedChoices(): AppliedTo[] {
	return APPLIED_TO.filter((each) => each !== "Selected text" || hasSelectedText());
}

function openedApplyTo(): AppliedTo {
	if (hasSelectedText()) return "Selected text";
	return currentDocument().sections.length > 1 ? "This section" : "Whole document";
}

/** What the Columns dialog opens with: the columns of the first section that the selection touches. */
export function openedColumns(): ColumnSettings {
	const [section] = selectedSections();
	const own = section?.columns ?? [];
	return {
		count: Math.max(1, own.length),
		equalWidth: section?.hasEqualColumns ?? true,
		spacing: own.length > 1 ? (own[0]?.spacing ?? USUAL_SPACING) : USUAL_SPACING,
		columns: own.map(({ width, spacing }) => ({ width, spacing })),
		lineBetween: section?.hasLineBetween ?? false,
		applyTo: openedApplyTo(),
		startNewColumn: false,
	};
}

// The commands

function countArgument({ count }: Arguments): number | undefined {
	const message = t("problem.field-between", {
		...{ field: t("columns.count"), least: 1, most: MOST_TEXT_COLUMNS },
	});
	const given = numberWithin(count, [1, MOST_TEXT_COLUMNS], message);
	if (given !== undefined && !Number.isInteger(given)) throw new Error(message);
	return given;
}

/** The columns that a list gives, or undefined where there is none. */
function listArgument({ columns }: Arguments, count: number): ColumnWidth[] | undefined {
	if (columns === undefined) return undefined;
	const message = t("problem.column-list", { count });
	if (!Array.isArray(columns) || columns.length !== count) throw new Error(message);
	return columns.map((column: unknown, at) => {
		const given = optionalSettings({ column }, "column");
		const width = numberWithin(given?.width, LENGTHS, message);
		const spacing = numberWithin(given?.spacing, LENGTHS, message);
		if (width === undefined) throw new Error(message);
		return { width, spacing: at === count - 1 ? 0 : (spacing ?? 0) };
	});
}

/** The settings that arguments give, those of the section where they leave one out. */
function columnSettings(args: Arguments): ColumnSettings {
	const opened = openedColumns();
	const room = columnRoom();
	const count = countArgument(args) ?? opened.count;
	const equalWidth = optionalFlag(args, "equalWidth") ?? opened.equalWidth;
	const field = t("columns.spacing", { number: 1 });
	const [least, most] = LENGTHS;
	const message = t("problem.field-points", { field, least, most });
	const spacing = numberWithin(args.spacing, LENGTHS, message) ?? opened.spacing;
	const kept = count === opened.count ? opened.columns : equalColumns(count, spacing, room);
	const listed = listArgument(args, count) ?? kept;
	return {
		...{ count, equalWidth, spacing },
		columns: equalWidth ? equalColumns(count, spacing, room) : fittedColumns(listed, room),
		lineBetween: optionalFlag(args, "lineBetween") ?? opened.lineBetween,
		applyTo: choice(args, "applyTo", { choices: APPLIED_TO, usual: opened.applyTo }),
		startNewColumn: optionalFlag(args, "startNewColumn") ?? false,
	};
}

/** Throws where one of several columns is too narrow for text. */
function checkWidths(columns: readonly ColumnWidth[]): void {
	if (columns.length === 1) return;
	const isNarrow = columns.some(({ width }) => width < LEAST_WIDTH - ROUNDING);
	if (isNarrow) throw new Error(t("problem.narrow-columns"));
}

/** What is set of the columns besides their widths. */
interface AppliedLook extends Pick<ColumnLook, "equalWidth" | "lineBetween"> {
	/** Whether the sections start a column too, all but the document's first. */
	readonly startsColumn?: boolean;
}

/** Sets the sections of a target in the columns that `columnsIn` makes of the width of their text. */
function setInColumns(
	{ document, selected, sections }: SetupTarget,
	{ equalWidth, lineBetween, startsColumn = false }: AppliedLook,
	columnsIn: (room: number) => readonly ColumnWidth[],
) {
	const pack = changeSections(document, sections, (setup, section) => {
		const columns = columnsIn(textWidthOf(section));
		checkWidths(columns);
		const isLater = section.last !== document.sections[0]?.last;
		return withColumns(startsColumn && isLater ? withStart(setup, NEW_COLUMN) : setup, {
			columns,
			hasEqualColumns: equalWidth || columns.length === 1,
			hasLineBetween: lineBetween,
		});
	});
	return { name: t("columns.menu"), pack, selection: selected };
}

function applyPreset(preset: Preset): void {
	if (hasNoBreakPlace()) return;
	const target = hasSelectedText()
		? selectedTarget(CONTINUOUS)
		: {
				document: currentDocument(),
				selected: selection(),
				sections: selectedSections(),
			};
	const look = {
		equalWidth: preset !== "Left" && preset !== "Right",
		lineBetween: target.sections[0]?.hasLineBetween ?? false,
	};
	const edit = setInColumns(target, look, (room) => presetColumns(preset, USUAL_SPACING, room));
	applyEdit({ ...edit, repeat: () => applyPreset(preset) });
}

function applyColumns(settings: ColumnSettings): void {
	if (hasNoBreakPlace()) return;
	const { applyTo, startNewColumn, equalWidth, count, spacing, columns } = settings;
	const startsColumn = applyTo === "This point forward" && startNewColumn;
	const target = targetOf(applyTo, startsColumn ? NEW_COLUMN : CONTINUOUS);
	const edit = setInColumns(target, { ...settings, startsColumn }, (room) =>
		equalWidth ? equalColumns(count, spacing, room) : fittedColumns(columns, room),
	);
	applyEdit({ ...edit, repeat: () => applyColumns(settings) });
}

export const commands: Commands = {
	[COLUMNS]: {
		run: (args) => applyPreset(requiredChoice(args, "preset", PRESETS)),
		disabled: hasNoBreakPlace,
	},
	[CUSTOM]: {
		run: (args) => applyColumns(columnSettings(args)),
		disabled: hasNoBreakPlace,
		dialog: (typed) => ({ ...columnSettings(typed) }),
	},
};

// The interface

/** Whether the Columns dialog is open. */
const [isSettingColumns, setSettingColumns] = createSignal(false);

export { isSettingColumns };

export function closeColumns(): void {
	setSettingColumns(false);
}

/** Sets the text in columns as the dialog says and closes it. On a problem it stays open and shows that. */
export function acceptColumns(session: HeadlessSession, settings: ColumnSettings): Promise<void> {
	const { columns, ...others } = settings;
	const args = settings.equalWidth ? others : { ...others, columns };
	return acceptDialog(session, CUSTOM, { ...args }, closeColumns);
}

/** The preset that the dialog's columns are, or undefined for others. */
export function chosenPreset({ columns, equalWidth }: ColumnSettings): Preset | undefined {
	return presetOf(columns, equalWidth, columnRoom());
}

/** The most columns that the dialog offers: each keeps the least width. */
export function mostCount({ spacing }: ColumnSettings): number {
	return Math.min(MOST_TEXT_COLUMNS, mostColumns(spacing, columnRoom(), LEAST_WIDTH));
}

/** The settings with the columns of a preset, the space between them kept. */
export function withPreset(settings: ColumnSettings, preset: Preset): ColumnSettings {
	const columns = presetColumns(preset, settings.spacing, columnRoom());
	const equalWidth = preset !== "Left" && preset !== "Right";
	return { ...settings, columns, count: columns.length, equalWidth };
}

/** The settings with another number of columns, equally wide at first. A number that no section can have changes nothing but the box. */
export function withCount(settings: ColumnSettings, count: number): ColumnSettings {
	const isPossible = Number.isInteger(count) && count >= 1 && count <= MOST_TEXT_COLUMNS;
	if (!isPossible) return { ...settings, count };
	return { ...settings, count, columns: equalColumns(count, settings.spacing, columnRoom()) };
}

/** The settings with columns that are all as wide, or that have widths of their own from now on. */
export function withEqualWidth(settings: ColumnSettings, equalWidth: boolean): ColumnSettings {
	if (!equalWidth) return { ...settings, equalWidth };
	return { ...withCount(settings, settings.columns.length), equalWidth };
}

/** The space between equal columns once what is typed for the first one holds for all of them. */
function equalSpacing({ count, spacing }: ColumnSettings, typed: TypedColumn): number {
	if (typed.width === undefined) return typed.spacing ?? spacing;
	return Math.max(0, (columnRoom() - count * typed.width) / Math.max(1, count - 1));
}

/** The settings once a width or a space of a column is typed, the other columns filling the width that leaves. */
export function withTypedColumn(settings: ColumnSettings, typed: TypedColumn): ColumnSettings {
	if (Number.isNaN(typed.width) || Number.isNaN(typed.spacing)) return settings;
	if (!settings.equalWidth) {
		return { ...settings, columns: retypedColumns(settings.columns, typed, columnRoom()) };
	}
	const spacing = equalSpacing(settings, typed);
	return withCount({ ...settings, spacing }, settings.count);
}

function presetName(preset: Preset): string {
	return t(`columns.${preset}`);
}

/** The presets with their names. */
export function namedPresets(): (readonly [Preset, string])[] {
	return PRESETS.map((preset) => [preset, presetName(preset)]);
}

/** The Columns submenu of the Layout menu, which checks what all the selected sections have. */
export function columnsAction(session: HeadlessSession, { disabled }: CommandState): MenuAction {
	const sections = selectedSections();
	const matches = (section: Section, preset: Preset) =>
		presetOf(section.columns, section.hasEqualColumns, textWidthOf(section)) === preset;
	const items = PRESETS.map((preset) => ({
		label: presetName(preset),
		isChoice: true,
		checked: sections.length > 0 && sections.every((section) => matches(section, preset)),
		run: () => void runCommand(session, COLUMNS, { preset }),
	}));
	const more = { label: t("columns.more"), run: () => setSettingColumns(true) };
	return {
		label: t("columns.menu"),
		disabled: disabled.includes(COLUMNS),
		submenu: [...items, more],
	};
}
