import type { HeadlessSession, PressCellIn } from "@openware/tool-sdk/headless";
import { optionalFlag, requiredChoice, requiredText, wholeNumber } from "../../model/arguments.ts";
import { readBorder } from "../../model/border.ts";
import { BORDER_CHOICES, isDrawn, sidesThere } from "../../model/border-choices.ts";
import { openBordersFor } from "../../model/borders-dialog.ts";
import { AUTOMATIC, LINE_STYLES, lineStyleOf } from "../../model/box-elements.ts";
import { givenColour, LINE_WIDTHS } from "../../model/box-settings.ts";
import {
	BOX_SIDES,
	type BoxLook,
	type BoxSide,
	type SideLine,
	type SideLook,
} from "../../model/box-sides.ts";
import { cellBoxChanges, cellBoxes } from "../../model/cell-box.ts";
import { cellsAlong, type WholeCell } from "../../model/cell-line.ts";
import { CELL_SIDES, type CellSide } from "../../model/cell-sides.ts";
import { changeParagraphs } from "../../model/change-paragraphs.ts";
import { hasNoTable } from "../../model/change-table.ts";
import { colourLabel, moreColours, pickerColours } from "../../model/colour-picker.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { enterTable } from "../../model/enter-table.ts";
import { boxLooks, formatBox, usualScope } from "../../model/format-box.ts";
import { endHighlighter } from "../../model/highlighter.ts";
import type { PagePoint } from "../../model/hit-test.ts";
import type { PlacedCell } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OfficePackage } from "../../model/package.ts";
import { pointSize } from "../../model/page-scale.ts";
import { endPainter } from "../../model/painter.ts";
import { endingSides, isBetween, pointedCells } from "../../model/pointed-cells.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import { showPreview } from "../../model/previewed-document.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { sketchLine } from "../../model/sketch-line.ts";
import type { TableBlock } from "../../model/stories.ts";
import { cellOfTable, tableArgument } from "../../model/table-argument.ts";
import { areaOfCells, textCell } from "../../model/table-grid.ts";
import {
	borderTool,
	gridlines,
	NO_BORDER,
	type PenStyle,
	penLine,
	setBorderTool,
	setGridlines,
	setTablePen,
	type TablePen,
	tablePen,
} from "../../model/table-pen.ts";
import { colourElement, colourHex } from "../../model/text-colour.ts";
import { isReading } from "../../model/view.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";

const BORDERS = "table.borders";
const PEN_STYLE = "table.pen-style";
const PEN_WEIGHT = "table.pen-weight";
const PEN_COLOUR = "table.pen-colour";
const BORDER_STYLE = "table.border-style";
const SAMPLER = "table.border-sampler";
const PAINTER = "table.border-painter";
const PAINT = "table.paint-border";
const GRIDLINES = "table.view-gridlines";

const PEN_STYLES: readonly PenStyle[] = [NO_BORDER, ...LINE_STYLES];

/** How the menus write each width of the pen. */
const WEIGHT_TEXTS: Readonly<Record<(typeof LINE_WIDTHS)[number], string>> = {
	0.25: "1/4",
	0.5: "1/2",
	0.75: "3/4",
	1: "1",
	1.5: "1 1/2",
	2.25: "2 1/4",
	3: "3",
	4.5: "4 1/2",
	6: "6",
};

/** The lines of Border Styles, and the colours that it has each of them in. */
const STYLED_LINES = [
	{ style: "Single solid line", weight: 0.5 },
	{ style: "Single solid line", weight: 1.5 },
	{ style: "Double solid lines", weight: 0.5 },
	{ style: "Thick-thin small gap", weight: 3 },
] as const;
const STYLED_COLOURS = [
	...["Text 1", "Accent 1", "Accent 2", "Accent 3"],
	...["Accent 4", "Accent 5", "Accent 6"],
] as const;

/** The pen of each item of Border Styles, by the name that table.border-style takes. */
const BORDER_STYLES: ReadonlyMap<string, TablePen & (typeof STYLED_LINES)[number]> = new Map(
	STYLED_LINES.flatMap((line) =>
		STYLED_COLOURS.map((colour) => [
			`${line.style}, ${WEIGHT_TEXTS[line.weight]} pt, ${colour}`,
			{ ...line, colour },
		]),
	),
);

// The pen

/** Has clicks on the sides of cells paint them, in place of any other pen that is on. */
function startPainting(): void {
	endPainter();
	endHighlighter();
	setBorderTool("painter");
}

/** Changes the pen, which the user then paints with. */
function takePen(change: Partial<TablePen>): void {
	setTablePen((before) => ({ ...before, ...change }));
	startPainting();
}

function choosePenStyle(args: Arguments): void {
	takePen({ style: requiredChoice(args, "style", PEN_STYLES) });
}

function choosePenWeight(args: Arguments): void {
	const weight = LINE_WIDTHS.find((each) => each === args.weight);
	if (weight === undefined) {
		throw new Error(t("problem.choice", { name: "weight", choices: LINE_WIDTHS.join(", ") }));
	}
	takePen({ weight });
}

function choosePenColour(args: Arguments): void {
	const colour = requiredText(args, "colour");
	givenColour(args, "colour", AUTOMATIC, currentDocument().looks.theme);
	takePen({ colour });
}

function chooseBorderStyle(args: Arguments): void {
	const name = requiredText(args, "style");
	const pen = BORDER_STYLES.get(name);
	if (pen === undefined) throw new Error(t("problem.no-border-style", { name }));
	takePen(pen);
}

/** The line of the pen that is chosen, or null for one that takes borders away. */
function currentLine(): SideLine | null {
	return penLine(tablePen(), currentDocument().looks.theme);
}

// The borders of the selected cells

/** Whether a border looks like one that a line draws. */
function looksLike(border: SideLook | null | undefined, line: SideLine | null): boolean {
	const drawn = line && readBorder(element("w:top", line), currentDocument().looks.theme);
	if (!border || !drawn) return !border && !drawn;
	return (
		border.style === drawn.style &&
		border.lineWidth === drawn.lineWidth &&
		border.colourName === drawn.colourName
	);
}

/** Whether cells have all of some borders already, as a line draws them. */
function haveLine(
	looks: readonly BoxLook[],
	sides: readonly BoxSide[],
	line: SideLine | null,
): boolean {
	return looks.every((look) => sides.every((side) => looksLike(look.sides.get(side), line)));
}

function drawBorders(args: Arguments): void {
	const border = requiredChoice(args, "border", BORDER_CHOICES);
	const on = optionalFlag(args, "on");
	const looks = boxLooks("Cell").slice(0, 1);
	const isNone = border === "no-border";
	const sides = isNone ? BOX_SIDES : sidesThere(border, looks);
	if (sides.length === 0) return;
	const line = currentLine();
	const draws = !isNone && (on ?? !haveLine(looks, sides, line));
	formatBox(t("borders.borders"), "Cell", {
		sides: new Map(sides.map((side) => [side, draws ? line : null])),
	});
}

// Painting and sampling one side

/** A side of a cell of a table. */
interface TableSide {
	readonly table: TableBlock;
	readonly cell: PressCellIn;
	readonly side: CellSide;
}

/** The sides that a drag paints in one line. */
interface PaintedSides {
	readonly table: TableBlock;
	readonly cells: readonly WholeCell[];
	readonly side: CellSide;
}

/** The side that arguments name, of a cell of the table they name or of the one the cursor is in. */
function sideArgument(args: Arguments): TableSide {
	const table = tableArgument(args);
	const cell = cellOfTable(table, wholeNumber(args, "row"), wholeNumber(args, "column"));
	return { table, cell, side: requiredChoice(args, "side", CELL_SIDES) };
}

function paintedArguments(args: Arguments): PaintedSides {
	const { table, cell, side } = sideArgument(args);
	const count = args.count === undefined ? 1 : wholeNumber(args, "count");
	const { cells, at } = cellsAlong(table, cell, side);
	const most = cells.length - at;
	if (count < 1 || count > most) throw new Error(t("problem.border-count", { most }));
	return { table, cells: cells.slice(at, at + count), side };
}

/** The document's package with the sides painted. */
function paintedPack({ table, cells, side }: PaintedSides): OfficePackage {
	const sides = new Map([[side, currentLine()]]);
	return changeParagraphs(currentDocument(), cellBoxChanges(table, cells, { sides }));
}

function paintBorder(args: Arguments): void {
	applyEdit({
		name: t("table-borders.painter"),
		pack: paintedPack(paintedArguments(args)),
		selection: selection(),
		repeat: () => paintBorder(args),
	});
}

/** The border that a cell shows at a side, or null for none. */
function borderOf({ table, cell, side }: TableSide): SideLook | null {
	const area = areaOfCells(table, [cell]);
	const [look] = area === undefined ? [] : cellBoxes(table, area, currentDocument().looks);
	return look?.sides.get(side) ?? null;
}

function sampleBorder(args: Arguments): void {
	const border = borderOf(sideArgument(args));
	if (border === null) throw new Error(t("problem.no-border"));
	const { style, lineWidth, colourName, colour } = border;
	const isKnown = colourElement(colourName, currentDocument().looks.theme) !== undefined;
	takePen({
		style: lineStyleOf(style) ?? "Single solid line",
		weight: lineWidth,
		colour: isKnown ? colourName : colour,
	});
}

const painter: Command = {
	run(args) {
		const isOn = optionalFlag(args, "on") ?? borderTool() !== "painter";
		if (isOn) startPainting();
		else setBorderTool(null);
	},
	// It can be turned off wherever the cursor has gone.
	disabled: (args) => args?.on !== false && hasNoTable(),
};

function viewGridlines(args: Arguments): void {
	setGridlines(optionalFlag(args, "on") ?? !gridlines());
}

export const commands: Commands = {
	[BORDERS]: { run: drawBorders, disabled: hasNoTable },
	[PEN_STYLE]: { run: choosePenStyle, disabled: hasNoTable },
	[PEN_WEIGHT]: { run: choosePenWeight, disabled: hasNoTable },
	[PEN_COLOUR]: { run: choosePenColour, disabled: hasNoTable },
	[BORDER_STYLE]: { run: chooseBorderStyle, disabled: hasNoTable },
	[SAMPLER]: { run: sampleBorder, disabled: isReadOnly },
	[PAINTER]: painter,
	[PAINT]: { run: paintBorder, disabled: () => isReadOnly() || borderTool() !== "painter" },
	[GRIDLINES]: { run: viewGridlines, disabled: isReading },
};

// The pointer

/** How far beside a cell's side a click still is on it, in CSS pixels. */
const REACH = 6;

/** The sides of a cell near a point, each with its distance. */
function sidesNear(placed: PlacedCell, { x, y }: PagePoint) {
	const reach = REACH / pointSize();
	const { left, top, height, frame } = placed;
	const isInside =
		isBetween(x, left - reach, frame.width + 2 * reach) &&
		isBetween(y, top - reach, height + 2 * reach);
	if (!isInside) return [];
	const distances = {
		left: Math.abs(x - left),
		right: Math.abs(x - left - frame.width),
		top: Math.abs(y - top),
		bottom: Math.abs(y - top - height),
	};
	return endingSides(placed)
		.filter((side) => distances[side] <= reach)
		.map((side) => ({ placed, side, distance: distances[side] }));
}

/** The side of a cell under a point of a page. */
function pointedSide(point: PagePoint): TableSide | undefined {
	const [nearest] = pointedCells(point)
		.flatMap((placed) => sidesNear(placed, point))
		.sort((one, other) => one.distance - other.distance);
	if (nearest === undefined) return undefined;
	const { table, row, column } = nearest.placed;
	const cell = textCell(table, row, column);
	return cell && { table, cell, side: nearest.side };
}

/** Where each cell along a side starts on a page, in points along that, or undefined for one on another page. */
function startsOn(page: number, { table, cells, side }: PaintedSides): (number | undefined)[] {
	const placed = shownLayout().pages[page]?.cells.filter((each) => each.table === table) ?? [];
	const byPlace = new Map(placed.map((each) => [`${each.row} ${each.column}`, each]));
	const isLevel = side === "top" || side === "bottom";
	return cells.map(({ row, column }) => {
		const cell = byPlace.get(`${row} ${column}`);
		return isLevel ? cell?.left : cell?.top;
	});
}

/** Paints a side of a cell once the button is let go, with those of the cells that the pointer is dragged along. The page shows them before that. */
function paintDrag(session: HeadlessSession, pressed: TableSide, page: number): PointerDrag {
	const { table, side } = pressed;
	const { cells, at } = cellsAlong(table, pressed.cell, side);
	const starts = startsOn(page, { table, cells, side });
	const isLevel = side === "top" || side === "bottom";
	let to = at;
	const first = () => Math.min(at, to);
	const count = () => Math.abs(to - at) + 1;
	const show = () => {
		const painted = cells.slice(first(), first() + count());
		showPreview(paintedPack({ table, cells: painted, side }));
	};
	show();
	return {
		move(point) {
			if (point.page !== page) return;
			const along = isLevel ? point.x : point.y;
			const under = starts.findLastIndex((start) => start !== undefined && start <= along);
			const next = under < 0 ? starts.findIndex((start) => start !== undefined) : under;
			if (next < 0 || next === to) return;
			to = next;
			show();
		},
		drop() {
			const { row, column } = cells[first()] ?? pressed.cell;
			void runCommand(session, PAINT, { row, column, side, count: count() });
			showPreview(null);
			return true;
		},
		cancel: () => showPreview(null),
	};
}

/** Paints the side of a cell that is pressed, or gives the pen its look, while a click does that. Tells of no drag where none is pressed. */
export function pressBorder(
	session: HeadlessSession,
	{ button, target }: MouseEvent,
	point: PagePoint,
): PointerDrag | undefined {
	const tool = borderTool();
	const isOnButton = target instanceof Element && target.closest("button") !== null;
	const pressed = tool === null || button !== 0 || isOnButton ? undefined : pointedSide(point);
	if (pressed === undefined) return undefined;
	void enterTable(session, pressed.table);
	if (tool === "painter") return paintDrag(session, pressed, point.page);
	const { row, column } = pressed.cell;
	void runCommand(session, SAMPLER, { row, column, side: pressed.side });
	return { move() {} };
}

// The menu

function samePen(one: TablePen, other: TablePen): boolean {
	return one.style === other.style && one.weight === other.weight && one.colour === other.colour;
}

/** The items of Borders, each checked while the selected cells have its borders. */
function borderItems(session: HeadlessSession): MenuAction[] {
	const looks = hasNoTable() ? [] : boxLooks("Cell").slice(0, 1);
	const items = BORDER_CHOICES.map((border) => ({
		label: t(`borders.${border}`),
		checked: isDrawn(border, looks),
		run: () => void runCommand(session, BORDERS, { border }),
	}));
	const open = () => openBordersFor(usualScope() === "Table" ? "Table" : "Cell");
	return [...items, { label: t("borders.title"), run: open }];
}

/** The gallery of Border Styles, a row for each line, and Border Sampler. */
function styleItems(session: HeadlessSession): MenuAction[] {
	const { theme } = currentDocument().looks;
	const drawn = [...BORDER_STYLES].map(([style, pen]): MenuAction => {
		const line = penLine(pen, theme);
		return {
			label: t("table-borders.styled", {
				line: t(`borders.line-${pen.style}`),
				size: WEIGHT_TEXTS[pen.weight],
				colour: colourLabel(pen.colour, theme),
			}),
			...(line && { sketch: sketchLine(line, theme) }),
			checked: samePen(pen, tablePen()),
			isChoice: true,
			run: () => void runCommand(session, BORDER_STYLE, { style }),
		};
	});
	return [
		{ label: t("table-borders.theme-borders"), drawn, drawnInRow: STYLED_COLOURS.length },
		{ label: t("table-borders.sampler"), run: () => setBorderTool("sampler") },
	];
}

function penStyleItems(session: HeadlessSession): MenuAction[] {
	return PEN_STYLES.map((style) => ({
		label: style === NO_BORDER ? t("borders.no-border") : t(`borders.line-${style}`),
		...(style === NO_BORDER ? {} : { line: style }),
		checked: style === tablePen().style,
		isChoice: true,
		run: () => void runCommand(session, PEN_STYLE, { style }),
	}));
}

function penWeightItems(session: HeadlessSession): MenuAction[] {
	return LINE_WIDTHS.map((weight) => ({
		label: t("borders.points", { size: WEIGHT_TEXTS[weight] }),
		checked: weight === tablePen().weight,
		isChoice: true,
		run: () => void runCommand(session, PEN_WEIGHT, { weight }),
	}));
}

function penColourItems(session: HeadlessSession): MenuAction[] {
	const { theme } = currentDocument().looks;
	const choose = (colour: string) => void runCommand(session, PEN_COLOUR, { colour });
	return [
		{ label: t("colour.automatic"), run: () => choose(AUTOMATIC) },
		...pickerColours(theme, choose),
		moreColours(() => colourHex(tablePen().colour, theme), choose),
	];
}

/** The items of the Table menu that draw borders, those of a table's right-click menu, and the key that puts the pen away, as the session's state has them now. */
export function tableBorderActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(BORDERS);
	const opening = (label: string, items: (session: HeadlessSession) => MenuAction[]) => ({
		label,
		disabled,
		get submenu() {
			return items(session);
		},
	});
	const styles = opening(t("table-borders.styles"), styleItems);
	const end: MenuAction = {
		label: t("table-borders.painter"),
		shortcuts: ["Escape"],
		run: () => void runCommand(session, PAINTER, { on: false }),
	};
	const menu: MenuAction[] = [
		opening(t("borders.borders"), borderItems),
		styles,
		opening(t("table-borders.pen-style"), penStyleItems),
		opening(t("table-borders.pen-weight"), penWeightItems),
		opening(t("table-borders.pen-colour"), penColourItems),
		{ ...plain(PAINTER, t("table-borders.painter")), checked: borderTool() === "painter" },
		{ ...plain(GRIDLINES, t("table-borders.gridlines")), checked: gridlines() },
	];
	return { menu, context: [styles], keys: borderTool() === null ? {} : { end } };
}
