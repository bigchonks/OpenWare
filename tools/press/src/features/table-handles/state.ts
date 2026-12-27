import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { flag, pointsBetween, requiredChoice, wholeNumber } from "../../model/arguments.ts";
import { changeTable } from "../../model/change-table.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { currentDocument, isReadOnly } from "../../model/document.ts";
import {
	commandDrag,
	type DragPreview,
	framesPreview,
	givenPoint,
} from "../../model/drag-preview.ts";
import {
	columnBorderMoved,
	type DraggedBorder,
	type DraggedPlace,
	type DraggedSize,
	draggedColumns,
	draggedHeight,
	fittedWidth,
	rowBorderMoved,
	tableMoved,
	tableSized,
} from "../../model/drag-table.ts";
import type { TableTarget } from "../../model/edit-table.ts";
import { editedHeader, headerAround } from "../../model/edited-header.ts";
import { enterTable } from "../../model/enter-table.ts";
import { cellOver, gridOf } from "../../model/grid-cells.ts";
import { isSameHeader } from "../../model/header-place.ts";
import { type PagePoint, placeAtPoint } from "../../model/hit-test.ts";
import type { PlacedCell } from "../../model/layout.ts";
import { pageArgument, pointArgument } from "../../model/page-arguments.ts";
import { pointSize } from "../../model/page-scale.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { hasNoSizes } from "../../model/size-table.ts";
import { currentLayout } from "../../model/state.ts";
import type { TableBlock } from "../../model/stories.ts";
import { type TableBox, tableAtCursor, tablesOnPage } from "../../model/table-boxes.ts";
import { MOST_WIDTH } from "../../model/table-limits.ts";
import { sumOf } from "../../model/table-parts.ts";
import { pointsFromTwips } from "../../model/units.ts";
import { t } from "../../text.ts";
import { measuredTable, type Stretch } from "./logic/measured-table.ts";

const MOVE = "table.move";
const SIZE = "table.size";
const MOVE_BORDER = "table.move-border";

const BORDERS = ["column", "row"] as const;

type BorderKind = (typeof BORDERS)[number];

// The commands

/** The place that arguments put a table's corner at, on the page that the table starts on unless they name another. */
function placeArguments(args: Arguments, table: TableBlock | undefined): DraggedPlace {
	const { pages, tables } = currentLayout();
	const own = table && pages[tables.get(table)?.page ?? 0];
	const page = args.page === undefined && own ? own : pageArgument(args, "page");
	const { x: left, y: top } = pointArgument(args, ["left", "top"], page);
	return { page: pages.indexOf(page), left, top };
}

/** The number of points that an argument holds, up to `most`, or undefined when it is left out. */
function lengthArgument(args: Arguments, name: string, most: number): number | undefined {
	return args[name] === undefined ? undefined : pointsBetween(args, name, { least: 0, most });
}

/** The size that arguments give a table with a number of rows. */
function sizeArguments(args: Arguments, rows: number): DraggedSize {
	return {
		width: lengthArgument(args, "width", MOST_WIDTH),
		height: lengthArgument(args, "height", MOST_WIDTH * rows),
		keepsRatio: flag(args, "lockAspectRatio"),
	};
}

/** The border that arguments name and how far it moves. */
function borderArguments(args: Arguments): DraggedBorder & { readonly border: BorderKind } {
	return {
		border: requiredChoice(args, "border", BORDERS),
		index: wholeNumber(args, "index"),
		by: pointsBetween(args, "by", { least: -MOST_WIDTH, most: MOST_WIDTH }),
		alone: flag(args, "alone"),
	};
}

/** Checks that a table has the column or the row that a border is after. */
function checkBorder({ table, widths }: TableTarget, border: BorderKind, index: number): void {
	const { number, rows } = table;
	if (border === "row" && rows[index - 1] === undefined) {
		throw new Error(t("problem.no-row", { number, row: index }));
	}
	if (border === "column" && (index < 0 || index > widths.length)) {
		throw new Error(t("problem.no-table-column", { number, column: index }));
	}
}

function moveTable(args: Arguments): void {
	const place = placeArguments(args, tableAtCursor());
	changeTable(
		() => t("table-handles.move"),
		(target) => tableMoved(target, place),
	);
}

function sizeTable(args: Arguments): void {
	const size = sizeArguments(args, tableAtCursor()?.rows.length ?? 1);
	if (size.width === undefined && size.height === undefined) return;
	changeTable(
		() => t("table-handles.size"),
		(target) => tableSized(target, size),
	);
}

function moveBorder(args: Arguments): void {
	const { border, ...dragged } = borderArguments(args);
	changeTable(
		() => t("table-handles.move-border"),
		(target) => {
			checkBorder(target, border, dragged.index);
			return border === "row"
				? rowBorderMoved(target, dragged)
				: columnBorderMoved(target, dragged);
		},
	);
}

export const commands: Commands = {
	[MOVE]: { run: moveTable, disabled: hasNoSizes },
	[SIZE]: { run: sizeTable, disabled: hasNoSizes },
	[MOVE_BORDER]: { run: moveBorder, disabled: hasNoSizes },
};

// The handles

/** A press that does nothing until the button is let go, as a click on a handle goes to that. */
const NO_DRAG: PointerDrag = { move() {} };

/** Drags a table by its move handle from a point of its page. */
function moveDrag(
	session: HeadlessSession,
	{ pressed, from }: Press,
	{ table, left, top, right, bottom }: TableBox,
): PointerDrag {
	return commandDrag({
		session,
		command: MOVE,
		pressed,
		prepare: () => enterTable(session, table),
		argumentsAt(to) {
			const corner = { page: to.page, x: left + to.x - from.x, y: top + to.y - from.y };
			const { x, y } = givenPoint(corner);
			return { left: x, top: y, page: to.page + 1 };
		},
		show(args) {
			const place = placeArguments(args, table);
			const frame = { ...place, width: right - left, height: bottom - top, rotation: 0 };
			return framesPreview(place.page, [frame]);
		},
	});
}

/** Where a press is, and the event of it. */
interface Press {
	readonly pressed: MouseEvent;
	readonly from: PagePoint;
}

/** Drags a table's sizing handle from a point of the page that the table ends on. */
function sizeDrag(session: HeadlessSession, { pressed, from }: Press, box: TableBox): PointerDrag {
	const { table, left, top, right, bottom } = box;
	const { heights = new Map() } = shownLayout().tables.get(table) ?? {};
	const width = right - left;
	const height = sumOf([...heights.values()].map((row) => row.height));
	return commandDrag({
		session,
		command: SIZE,
		pressed,
		prepare: () => enterTable(session, table),
		argumentsAt(to, event) {
			if (to.page !== from.page) return undefined;
			const wide = Math.max(1, width + to.x - from.x);
			const high = Math.max(1, height + to.y - from.y);
			if (!event.shiftKey) {
				const most = MOST_WIDTH * table.rows.length;
				return { width: Math.min(MOST_WIDTH, wide), height: Math.min(most, high) };
			}
			const scale = Math.max(wide / width, high / height);
			return { width: Math.min(MOST_WIDTH, width * scale), lockAspectRatio: true };
		},
		show(args) {
			const size = sizeArguments(args, table.rows.length);
			const across = (size.width ?? width) / width;
			const down = size.keepsRatio ? across : (size.height ?? height) / height;
			// On a page that the table goes on to, its other rows are on those before.
			const gained = height * (down - 1);
			const frame = { left, top, width: width * across, height: bottom - top + gained };
			return framesPreview(from.page, [{ ...frame, rotation: 0 }]);
		},
	});
}

/** The handle that is pressed and the table it is of, or undefined where none is. */
function handleUnder({ target }: MouseEvent) {
	const handle = target instanceof Element ? target.closest("[data-table-handle]") : null;
	const page = Number(handle?.closest("[data-page]")?.getAttribute("data-page"));
	const box = tablesOnPage(page)[Number(handle?.getAttribute("data-table-box"))];
	if (handle === null || box === undefined) return undefined;
	return { box, isMove: handle.getAttribute("data-table-handle") === "move" };
}

/** Whether the pages are not those that a table keeps its place on. */
function hasNoPlaces(): boolean {
	return shownLayout().frame !== undefined;
}

// The borders

/** How far beside a border the pointer takes hold of it, in CSS pixels. */
const BORDER_REACH = 3;

/** A border between two columns or below a row, where a cell has it. Lengths are points from the page's corner. */
export interface PointedBorder extends Pick<DraggedBorder, "index"> {
	readonly border: BorderKind;
	readonly table: TableBlock;
	readonly left: number;
	readonly top: number;
	/** How long the cell's side is. */
	readonly length: number;
}

function isBetween(value: number, from: number, length: number): boolean {
	return value >= from && value <= from + length;
}

/** The border of a cell near a point, one between columns first. */
function borderOf(cell: PlacedCell, { x, y }: PagePoint): PointedBorder | undefined {
	const { table, row, column, left, top, height, frame } = cell;
	const reach = BORDER_REACH / pointSize();
	const grid = gridOf(table);
	const own = grid[row - 1]?.[column - 1];
	if (own === undefined) return undefined;
	const isNear = (one: number, other: number) => Math.abs(one - other) <= reach;
	const [right, bottom] = [left + frame.width, top + height];
	if (isBetween(y, top, height)) {
		const upright = { table, border: "column", top, length: height } as const;
		if (isNear(x, left)) return { ...upright, index: own.left, left };
		if (isNear(x, right)) return { ...upright, index: own.right + 1, left: right };
	}
	// A cell merged down has no border where it goes on.
	const goesOn = cellOver(grid, row, own.left)?.cell.continues ?? false;
	if (goesOn || !isBetween(x, left, frame.width) || !isNear(y, bottom)) return undefined;
	return { table, border: "row", index: row, left, top: bottom, length: frame.width };
}

/** The border of a table near a point of a page that a drag moves, in the text that is edited and under no object. */
function borderAt(point: PagePoint): PointedBorder | undefined {
	const page = shownLayout().pages[point.page];
	if (page === undefined || isReadOnly()) return undefined;
	const isCovered = page.objects.some(({ left, top, drawing }) => {
		return isBetween(point.x, left, drawing.width) && isBetween(point.y, top, drawing.height);
	});
	if (isCovered) return undefined;
	const edited = editedHeader();
	const document = currentDocument();
	const cells = page.cells.filter(({ table }) =>
		isSameHeader(headerAround(document, table.story.where), edited),
	);
	return cells.map((cell) => borderOf(cell, point)).findLast((border) => border !== undefined);
}

/** The border near a place of a page, in CSS pixels from its corner. */
export function borderNear(
	page: number,
	{ x, y }: { readonly x: number; readonly y: number },
): PointedBorder | undefined {
	const size = pointSize();
	return borderAt({ page, x: x / size, y: y / size });
}

/** The widths of a table's columns and the heights of its rows on a page, where they stand there. */
interface Measures {
	readonly page: number;
	readonly columns: readonly Stretch[];
	readonly rows: readonly Stretch[];
}

/** What the rulers of a page show while a border is dragged with Alt held, or null. */
const [measures, setMeasures] = createSignal<Measures | null>(null);

export { measures };

/** The rows of a table that a page shows, by their numbers. */
function rowsOn(page: number, table: TableBlock): Map<number, Stretch> {
	const cells = shownLayout().pages[page]?.cells.filter((cell) => cell.table === table) ?? [];
	return new Map(cells.map(({ row, top, height }) => [row, { start: top, length: height }]));
}

/** The columns and rows of a table on a page once a border is dragged. */
function draggedMeasures(page: number, table: TableBlock, dragged: Arguments): Measures {
	const { border, ...how } = borderArguments(dragged);
	const { left = 0, frame } = shownLayout().tables.get(table) ?? {};
	const before = frame?.columns ?? [];
	const isColumn = border === "column";
	const columns =
		frame && isColumn ? draggedColumns(table, frame, how).map(pointsFromTwips) : before;
	const start = isColumn && how.index === 0 ? left + (before[0] ?? 0) - (columns[0] ?? 0) : left;
	const rows = rowsOn(page, table);
	const [first] = rows.values();
	const heights = [...rows].map(([row, { length }]) => {
		return !isColumn && row === how.index ? draggedHeight(length, how.by) : length;
	});
	return {
		page,
		columns: measuredTable(start, columns),
		rows: measuredTable(first?.start ?? 0, heights),
	};
}

/** The line that shows where a border is dragged to. */
function borderPreview(page: number, border: PointedBorder, args: Arguments): DragPreview {
	const { columns, rows } = draggedMeasures(page, border.table, args);
	const nothing = framesPreview(page, []);
	if (border.border === "column") {
		const [stretch, next] = [columns[border.index - 1], columns[0]];
		const across = stretch === undefined ? next?.start : stretch.start + stretch.length;
		return { ...nothing, across };
	}
	const at = [...rowsOn(page, border.table).keys()].indexOf(border.index);
	const row = rows[at];
	return { ...nothing, down: row && row.start + row.length };
}

/** Puts the cursor where a border is clicked and not dragged. */
function placeCursor(session: HeadlessSession, point: PagePoint): void {
	const place = placeAtPoint(shownLayout(), point, editedHeader()?.side ?? "body");
	if (place !== undefined) void runCommand(session, "text.place", { ...place });
}

/** Drags a border from a point of its page, with Shift so that the column right of it keeps its width. */
function borderDrag(
	session: HeadlessSession,
	{ pressed, from }: Press,
	pointed: PointedBorder,
): PointerDrag {
	const { table, border, index } = pointed;
	let args: Arguments | undefined;
	const drag = commandDrag({
		session,
		command: MOVE_BORDER,
		pressed,
		prepare: () => enterTable(session, table),
		argumentsAt(to, event) {
			if (to.page !== from.page) return undefined;
			const by = border === "column" ? to.x - from.x : to.y - from.y;
			const within = Math.min(MOST_WIDTH, Math.max(-MOST_WIDTH, by));
			args = { border, index, by: within, alone: event.shiftKey };
			return args;
		},
		show: (shown) => borderPreview(from.page, pointed, shown),
	});
	return {
		move(point, event) {
			drag.move(point, event);
			const isMeasured = event.altKey && args !== undefined;
			setMeasures(isMeasured ? draggedMeasures(from.page, table, args ?? {}) : null);
		},
		drop() {
			setMeasures(null);
			const isDragged = drag.drop?.() ?? false;
			if (!isDragged) placeCursor(session, from);
			return isDragged;
		},
		cancel() {
			setMeasures(null);
			drag.cancel?.();
		},
	};
}

/** Makes the column left of a border as wide as its contents, or the first one for the table's left edge. */
function fitColumn(session: HeadlessSession, { table, index: at }: PointedBorder): void {
	const layout = shownLayout();
	const { frame } = layout.tables.get(table) ?? {};
	const index = Math.max(1, at);
	if (frame === undefined) return;
	const wanted = fittedWidth(table, frame, index - 1, ({ story }) => layout.textWidth(story));
	const by = wanted - (frame.columns[index - 1] ?? wanted);
	void runCommand(session, MOVE_BORDER, { border: "column", index, by, alone: true });
}

/** Starts what a press on a border does: a drag, or for a double-click on a column's that fits the column. */
function pressBorder(session: HeadlessSession, press: Press, border: PointedBorder): PointerDrag {
	if (border.border === "row" || press.pressed.detail !== 2) {
		return borderDrag(session, press, border);
	}
	void enterTable(session, border.table);
	fitColumn(session, border);
	return NO_DRAG;
}

/** Starts dragging the handle or the border of a table that is pressed, or tells that neither is. */
export function pressTable(
	session: HeadlessSession,
	pressed: MouseEvent,
	from: PagePoint,
): PointerDrag | undefined {
	const held = handleUnder(pressed);
	const press = { pressed, from };
	if (held === undefined) {
		const border = pressed.button === 0 ? borderAt(from) : undefined;
		return border && pressBorder(session, press, border);
	}
	const { box, isMove } = held;
	if (isReadOnly() || pressed.button !== 0 || (isMove && hasNoPlaces())) return NO_DRAG;
	return isMove ? moveDrag(session, press, box) : sizeDrag(session, press, box);
}
