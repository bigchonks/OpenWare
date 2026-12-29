import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { flag, optionalFlag } from "../../model/arguments.ts";
import { changedSettings } from "../../model/changed-settings.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import {
	changeGridView,
	type GridSettings,
	givenGrid,
	gridlinesShown,
	gridSettings,
	withGrid,
} from "../../model/drawing-grid.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { facesPages } from "../../model/multiple-pages.ts";
import { keepGridDefault } from "../../model/new-document-defaults.ts";
import { notePlace } from "../../model/note-place.ts";
import { lengthRange } from "../../model/page-settings.ts";
import { rulers, setRulers } from "../../model/rulers.ts";
import { selectedSections } from "../../model/selected-sections.ts";
import { cursorPlace } from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { hasNoSizes } from "../../model/size-table.ts";
import { selectedPage } from "../../model/state.ts";
import { rowsOnPage, tableAtCursor } from "../../model/table-boxes.ts";
import { MOST_WIDTH } from "../../model/table-limits.ts";
import { isReading, view } from "../../model/view.ts";
import { t } from "../../text.ts";
import { columnEdges } from "./logic/column-edges.ts";

const RULER = "view.ruler";
const GRIDLINES = "view.gridlines";
const GRID = "view.grid-settings";

// The commands

/** Whether the rulers cannot be switched: in Outline view, and while a note is edited. */
function hasFixedRulers(): boolean {
	const cursor = cursorPlace(selection());
	return view() === "outline" || notePlace(cursor?.in ?? null) !== undefined;
}

/** Changes the grid and the guides, what the document holds of them as one step of Undo. */
function changeGrid(given: Partial<GridSettings>): void {
	const document = currentDocument();
	const pack = withGrid(document, given);
	if (pack !== document.pack) {
		applyEdit({
			name: t("ruler-gridlines.title"),
			pack,
			selection: selection(),
			repeat: () => changeGrid(given),
		});
	}
	changeGridView(given);
}

async function setGrid(args: Arguments): Promise<void> {
	const given = givenGrid(args);
	const isDefault = flag(args, "asDefault");
	changeGrid(given);
	if (isDefault) await keepGridDefault(gridSettings());
}

export const commands: Commands = {
	[RULER]: {
		run(args) {
			setRulers(optionalFlag(args, "on") ?? !rulers());
		},
		disabled: hasFixedRulers,
		pressed: () => (rulers() ? t("ruler.show") : undefined),
	},
	[GRIDLINES]: {
		run: (args) =>
			changeGridView({ displayGridlines: optionalFlag(args, "on") ?? !gridlinesShown() }),
		disabled: isReading,
		pressed: () => (gridlinesShown() ? t("ruler-gridlines.show") : undefined),
	},
	[GRID]: {
		run: setGrid,
		disabled: isReadOnly,
		dialog: (typed) => ({
			...gridSettings(),
			...givenGrid(typed),
			asDefault: flag(typed, "asDefault"),
		}),
	},
};

// The menus and the dialog

const [isSettingGrid, setIsSettingGrid] = createSignal(false);

/** Whether the Grid and Guides dialog is open. */
export { isSettingGrid };

export function closeGrid(): void {
	setIsSettingGrid(false);
}

/** The items of the View menu, and the one of Arrange > Align that opens the dialog. */
export function rulerActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	const settings: MenuAction = {
		label: t("ruler-gridlines.open"),
		disabled: state.disabled.includes(GRID),
		run: () => setIsSettingGrid(true),
	};
	return {
		ruler: toggle(RULER, t("ruler.show")),
		gridlines: toggle(GRIDLINES, t("ruler-gridlines.show")),
		settings,
	};
}

/** Sets what was changed in the dialog and closes it. On a problem it stays open and shows that. */
export function acceptGrid(session: HeadlessSession, settings: GridSettings): Promise<void> {
	return acceptDialog(session, GRID, changedSettings(gridSettings(), settings), closeGrid);
}

/** Sets the grid as the dialog says, and that of new documents from now on. */
export function acceptGridDefault(session: HeadlessSession, settings: GridSettings): Promise<void> {
	return acceptDialog(session, GRID, { ...settings, asDefault: true }, closeGrid);
}

// The rulers

/** The part of a page between its top and bottom margins, as the vertical ruler measures it. */
export function currentHeight() {
	const layout = shownLayout();
	const page = selectedPage(layout, selection()) - 1;
	const { height = 0, margins = { top: 0, bottom: 0 } } = layout.pages[page] ?? {};
	return {
		page,
		left: margins.top,
		width: height - margins.top - margins.bottom,
		pageWidth: height,
	};
}

export type MarginSide = "left" | "right" | "top" | "bottom";

/** Whether no margin can be dragged: while Viewing, and in a text box or a note. */
export function hasFixedMargins(): boolean {
	return isReadOnly() || selectedSections().length === 0;
}

/** The place of a margin across or down the cursor's page, in points from its edge, or undefined in a view without pages. */
export function marginPlace(side: MarginSide): number | undefined {
	const layout = shownLayout();
	const page = layout.pages[selectedPage(layout, selection()) - 1];
	if (page === undefined || layout.frame !== undefined) return undefined;
	const { width, height, margins } = page;
	if (side === "right") return width - margins.right;
	return side === "bottom" ? height - margins.bottom : margins[side];
}

/** The margin that Page Setup calls the one on a side of the cursor's page: facing pages have theirs the other way round on the even ones. */
function settingOf(side: MarginSide): MarginSide {
	const isEven = selectedPage(shownLayout(), selection()) % 2 === 0;
	const isMirrored = isEven && facesPages(currentDocument().multiplePages);
	if (!isMirrored || side === "top" || side === "bottom") return side;
	return side === "left" ? "right" : "left";
}

/** Moves a margin of the cursor's section by some points to the right or down. */
export function dropMargin(session: HeadlessSession, side: MarginSide, by: number): void {
	const [section] = selectedSections();
	if (section === undefined || by === 0) return;
	const name = settingOf(side);
	const grows = side === "left" || side === "top";
	const [least, most] = lengthRange(name);
	const wanted = section.margins[name] + (grows ? by : -by);
	const margin = Number(Math.min(most, Math.max(least, wanted)).toFixed(2));
	void runCommand(session, "layout.page-setup", { [name]: margin, applyTo: "This section" });
}

/** A border of the cursor's table on a ruler. */
export interface RulerBorder {
	readonly border: "column" | "row";
	/** As table.move-border counts it. */
	readonly index: number;
	/** In points from the page's edge. */
	readonly place: number;
}

/** Whether the borders of the cursor's table cannot be dragged. */
export { hasNoSizes as hasFixedBorders };

/** The borders beside the columns of the cursor's table, its left edge first. */
export function columnBorders(): RulerBorder[] {
	const table = tableAtCursor();
	const placed = table && shownLayout().tables.get(table);
	if (placed === undefined) return [];
	return columnEdges(placed.left, placed.frame.columns).map((place, index) => ({
		border: "column",
		index,
		place,
	}));
}

/** The borders below the rows of the cursor's table that its page shows. */
export function rowBorders(): RulerBorder[] {
	const table = tableAtCursor();
	if (table === undefined) return [];
	const rows = rowsOnPage(currentHeight().page, table);
	return [...rows].map(([index, { start, length }]) => ({
		border: "row",
		index,
		place: start + length,
	}));
}

/** What a border's marker is called. */
export function borderName({ border, index }: RulerBorder): string {
	if (border === "row") return t("ruler.row-border", { row: index });
	return index === 0 ? t("ruler.table-edge") : t("ruler.column-border", { column: index });
}

/** Moves a border of the cursor's table by some points to the right or down. */
export function dropBorder(
	session: HeadlessSession,
	{ border, index }: RulerBorder,
	by: number,
): void {
	if (by === 0) return;
	const within = Math.min(MOST_WIDTH, Math.max(-MOST_WIDTH, by));
	void runCommand(session, "table.move-border", { border, index, by: within });
}
