import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { flag, optionalFlag, requiredText } from "../../model/arguments.ts";
import { NO_COLOUR } from "../../model/box-elements.ts";
import { changeTable, hasNoTable } from "../../model/change-table.ts";
import {
	cellsShaded,
	hasStyle,
	optionChanged,
	tableStyled,
	tableUnstyled,
} from "../../model/change-table-design.ts";
import { fillColours } from "../../model/colour-picker.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { tableTarget } from "../../model/edit-table.ts";
import { boxLooks } from "../../model/format-box.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { showPreview } from "../../model/previewed-document.ts";
import { tableAtCursor } from "../../model/table-boxes.ts";
import { NEW_TABLE_OPTIONS, type TableOption, tableOptions } from "../../model/table-options.ts";
import type { TableStyleGroup } from "../../model/table-style-catalog.ts";
import { sketchTableStyle } from "../../model/table-style-sketch.ts";
import {
	BUILT_IN_TABLE_STYLES,
	type BuiltInTableStyle,
	ownTableStyles,
	tableStyleName,
} from "../../model/table-styles.ts";
import { t } from "../../text.ts";

const STYLE = "table.style";
const CLEAR = "table.clear-style";
const SHADING = "table.shading";

/** What the command table.shading takes for No Colour. */
const NONE = "none";

/** The command of each style option, in the order of the menu. */
const OPTION_COMMANDS = [
	["table.header-row", "headerRow"],
	["table.total-row", "totalRow"],
	["table.banded-rows", "bandedRows"],
	["table.first-column", "firstColumn"],
	["table.last-column", "lastColumn"],
	["table.banded-columns", "bandedColumns"],
] as const satisfies readonly (readonly [string, TableOption])[];

/** The groups of the gallery after the user's own styles. */
const GROUPS: readonly TableStyleGroup[] = ["plain", "grid", "list"];

/** How many styles stand in a row of the gallery: one in Text 1 and one in each accent. */
const STYLES_IN_ROW = 7;

/** How long the pointer rests on a style before the table shows it, in milliseconds. */
const PREVIEW_DELAY = 150;

// Commands

/** The options of the table with the cursor. */
function currentOptions() {
	const table = tableAtCursor();
	return table === undefined ? NEW_TABLE_OPTIONS : tableOptions(table.element);
}

/** The command that switches a style option the way `on` says, or else over. */
function optionCommand(option: TableOption): Command {
	return {
		run(args) {
			const before = currentOptions()[option];
			const isOn = optionalFlag(args, "on") ?? !before;
			if (isOn === before) return;
			changeTable(
				() => t(`table-design.${option}`),
				(target) => optionChanged(target, option, isOn),
			);
		},
		disabled: hasNoTable,
	};
}

function applyStyle(args: Arguments): void {
	const style = requiredText(args, "style");
	const clears = flag(args, "clearFormatting");
	changeTable(
		() => t("table-design.style"),
		(target) => tableStyled(target, style, clears),
	);
}

function clearStyle(): void {
	const table = tableAtCursor();
	if (table === undefined || !hasStyle(table)) return;
	changeTable(() => t("table-design.style"), tableUnstyled);
}

function shadeCells(args: Arguments): void {
	const colour = requiredText(args, "colour");
	changeTable(
		() => t("shading.shading"),
		(target) => cellsShaded(target, colour === NONE ? NO_COLOUR : colour),
	);
}

export const commands: Commands = {
	...Object.fromEntries(
		OPTION_COMMANDS.map(([command, option]) => [command, optionCommand(option)]),
	),
	[STYLE]: { run: applyStyle, disabled: hasNoTable },
	[CLEAR]: { run: clearStyle, disabled: hasNoTable },
	[SHADING]: { run: shadeCells, disabled: hasNoTable },
};

// The preview of a style on the table

let waiting: ReturnType<typeof setTimeout> | undefined;

/** Has the pages show the table with the cursor in a style. */
function previewStyle(style: string): void {
	const target = hasNoTable() ? undefined : tableTarget();
	if (target !== undefined) showPreview(tableStyled(target, style, false).pack);
}

/** Shows a style on the table once the pointer rests on it, or the table as it is again. */
function pointAtStyle(style: string, isPointedAt: boolean): void {
	clearTimeout(waiting);
	if (isPointedAt) waiting = setTimeout(() => previewStyle(style), PREVIEW_DELAY);
	else showPreview(null);
}

// The menus

/** An item for what Press cannot do with table styles yet. */
function laterItem(label: string): MenuAction {
	return { label, disabled: true };
}

/** What a right-click on a style of the gallery offers. */
function styleMenu(session: HeadlessSession, style: string): MenuAction[] {
	const apply = (clearFormatting: boolean) =>
		void runCommand(session, STYLE, { style, clearFormatting });
	return [
		{ label: t("table-design.apply-clear"), run: () => apply(true) },
		{ label: t("table-design.apply-maintain"), run: () => apply(false) },
		laterItem(t("table-design.new")),
		laterItem(t("table-design.modify")),
		laterItem(t("table-design.delete")),
		laterItem(t("table-design.default")),
	];
}

/** A built-in style's name in the language of the interface. */
function styleLabel({ family, accent }: BuiltInTableStyle): string {
	const style = t(`table-style.${family.name}`);
	return accent === undefined
		? style
		: t("table-design.in-colour", { style, colour: t(`colour.${accent}`) });
}

/** The gallery of table styles, each drawn as it looks with the options of the table with the cursor. */
function galleryItems(session: HeadlessSession): MenuAction[] {
	const { styles } = currentDocument().looks;
	const table = tableAtCursor();
	const [cell] = table?.rows.flatMap((row) => row.cells) ?? [];
	const chosen = tableStyleName(styles, cell?.story.tableStyle?.id);
	const options = currentOptions();
	const item = (style: string, label: string): MenuAction => ({
		label,
		get sketch() {
			return sketchTableStyle(style, options);
		},
		others: styleMenu(session, style),
		checked: style === chosen,
		isChoice: true,
		preview: (isPointedAt) => pointAtStyle(style, isPointedAt),
		run: () => void runCommand(session, STYLE, { style }),
	});
	const group = (label: string, drawn: readonly MenuAction[]): MenuAction => ({
		label,
		drawn,
		drawnInRow: STYLES_IN_ROW,
	});
	const own = ownTableStyles(styles).map((name) => item(name, name));
	const builtIn = GROUPS.map((each) => {
		const inGroup = BUILT_IN_TABLE_STYLES.filter(({ family }) => family.group === each);
		return group(
			t(`table-design.${each}`),
			inGroup.map((style) => item(style.name, styleLabel(style))),
		);
	});
	return own.length === 0 ? builtIn : [group(t("table-design.custom"), own), ...builtIn];
}

/** The colours that fill the selected cells. */
function shadingItems(session: HeadlessSession): MenuAction[] {
	return fillColours({
		theme: currentDocument().looks.theme,
		current: () => boxLooks("Cell")[0]?.shading?.hex,
		choose: (colour) => void runCommand(session, SHADING, { colour }),
	});
}

/** The items of the Table menu for the design of a table, as the session's state has them now. */
export function tableDesignActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(STYLE);
	const options = currentOptions();
	const optionItems = OPTION_COMMANDS.map(([command, option]) => ({
		...plain(command, t(`table-design.${option}`)),
		checked: options[option],
	}));
	const menu: MenuAction[] = [
		{ label: t("table-design.options"), disabled, submenu: optionItems },
		{
			label: t("table-design.styles"),
			disabled,
			get submenu() {
				return [
					...galleryItems(session),
					laterItem(t("table-design.modify")),
					plain(CLEAR, t("table-design.clear")),
					laterItem(t("table-design.new")),
				];
			},
		},
		{
			label: t("shading.shading"),
			disabled,
			get submenu() {
				return shadingItems(session);
			},
		},
	];
	return { menu };
}
