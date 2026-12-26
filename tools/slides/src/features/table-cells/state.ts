import { actedCells, actedRegion, hasNoGrid } from "../../model/acted-cells.ts";
import { choice, givenChoice, optionalFlag } from "../../model/arguments.ts";
import { isAspectLocked } from "../../model/aspect-lock.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { editedCell, onlyTable, selectedCells, textObjects } from "../../model/object-selection.ts";
import { givenLength, givenSides, sizeObjects } from "../../model/size-objects.ts";
import {
	type LineLengths,
	NARROWEST_COLUMN,
	withColumnWidths,
	withRowHeights,
} from "../../model/table-element.ts";
import {
	type GridAxis,
	type GridRegion,
	type LineRange,
	linesIn,
	readGrid,
} from "../../model/table-grid.ts";
import { changeBodies, withCellAttributes, withTextAttributes } from "../../model/text-body.ts";
import { commonDirection, DIRECTION_NAMES, TEXT_DIRECTIONS } from "../../model/text-direction.ts";
import { changeParagraphs } from "../../model/text-edit.ts";
import { givenMargins, MARGIN_SIDES, type Margins } from "../../model/text-margins.ts";
import { emuOf } from "../../model/units.ts";
import { withAttribute, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

/** What a:pPr calls the alignments of Table > Align. */
const ALIGNMENTS = { left: "l", centre: "ctr", right: "r" } as const;

type Alignment = keyof typeof ALIGNMENTS;

/** What a:tcPr calls the places of a cell's text. */
const ANCHORS = { top: "t", middle: "ctr", bottom: "b" } as const;

type Anchor = keyof typeof ANCHORS;

function evenMargins(margin: number): Margins {
	return { left: margin, right: margin, top: margin, bottom: margin };
}

/** The margins that Table > Cell Margins offers, in points. */
export const CELL_MARGINS = {
	normal: { left: 7.2, right: 7.2, top: 3.6, bottom: 3.6 },
	none: evenMargins(0),
	narrow: evenMargins(3.6),
	wide: evenMargins(10.8),
} as const satisfies Record<string, Margins>;

type MarginChoice = keyof typeof CELL_MARGINS;

/** What each choice takes, in the order that menus list them. */
export const ALIGNMENT_NAMES = Object.keys(ALIGNMENTS) as Alignment[];
export const ANCHOR_NAMES = Object.keys(ANCHORS) as Anchor[];
export const MARGIN_NAMES = Object.keys(CELL_MARGINS) as MarginChoice[];

/** Margins that differ by less than this, in points, are the same to a person. */
const SAME_MARGIN = 0.01;

/** Throws when a command is given nothing to change. */
function checkGiven(given: Readonly<Record<string, unknown>>, problem: Parameters<typeof t>[0]) {
	if (Object.values(given).every((value) => value === undefined)) throw new Error(t(problem));
}

// Sizes

/** Changes the graphic frame of the table that is edited or selected. */
function changeTable(change: (frame: XmlElement) => XmlElement): void {
	const object = onlyTable();
	if (object !== undefined) changeObjects([{ object }], change);
}

/** Each row or column of a range with the same length, or none of them where it is undefined. */
function evenLengths(range: LineRange, length: number | undefined): LineLengths {
	if (length === undefined) return new Map();
	return new Map(linesIn(range).map((line) => [line + 1, length]));
}

function setCellSize(args: Arguments): void {
	const height = givenLength(args, "height", t("format-table.row-height"));
	const width = givenLength(args, "width", t("format-table.column-width"));
	checkGiven({ height, width }, "problem.cell-size");
	const wide = width === undefined ? undefined : Math.max(width, NARROWEST_COLUMN);
	changeTable((frame) => {
		const region = actedRegion(readGrid(frame));
		if (region === undefined) return frame;
		// A row that becomes too low for its text is made as high as that once the fonts are there.
		const sized = withRowHeights(frame, evenLengths(region.rows, height));
		return withColumnWidths(sized, evenLengths(region.columns, wide));
	});
}

/** The table that is edited or selected, as a list. */
function chosenTables() {
	const table = onlyTable();
	return table === undefined ? [] : [table];
}

function setTableSize(args: Arguments): void {
	const [size, lock] = [givenSides(args), optionalFlag(args, "lockAspectRatio")];
	checkGiven({ ...size, lock }, "problem.table-size");
	sizeObjects(chosenTables, { size, lock });
}

/** The rows and columns that are evened out: those of the selected cells, or all of the table while no block is selected. */
function distributedRegion(frame: XmlElement): GridRegion {
	const grid = readGrid(frame);
	const whole = {
		rows: { start: 0, size: grid.rows.length },
		columns: { start: 0, size: grid.columns.length },
	};
	return selectedCells().length === 0 ? whole : (actedRegion(grid) ?? whole);
}

/** Gives rows or columns the same length, which add up to what they did before. */
function distribute(axis: GridAxis): void {
	const lengths = onlyTable()?.table?.[axis] ?? [];
	const withLengths = axis === "rows" ? withRowHeights : withColumnWidths;
	changeTable((frame) => {
		const range = distributedRegion(frame)[axis];
		const shared = lengths.slice(range.start, range.start + range.size);
		const total = shared.reduce((sum, length) => sum + length, 0);
		return withLengths(frame, evenLengths(range, total / range.size));
	});
}

// Cells

/** Changes the a:tc of each selected cell, or of the cursor's cell. */
function changeCells(change: (cell: XmlElement) => XmlElement): void {
	const items = textObjects().map((object) => ({ object }));
	changeObjects(items, change);
}

function setMargins(args: Arguments): void {
	const named = choice(args, "margins", { choices: MARGIN_NAMES, usual: undefined });
	const typed = givenMargins(args, (side) => t(`format-table.${side}-margin`));
	const margins: Partial<Margins> = {
		...(named === undefined ? {} : CELL_MARGINS[named]),
		...typed,
	};
	checkGiven(margins, "problem.margins");
	const emuGiven = (margin: number | undefined) =>
		margin === undefined ? undefined : emuOf(margin);
	const { left, right, top, bottom } = margins;
	changeCells((cell) =>
		withTextAttributes(cell, {
			marL: emuGiven(left),
			marR: emuGiven(right),
			marT: emuGiven(top),
			marB: emuGiven(bottom),
		}),
	);
}

function alignText(args: Arguments): void {
	const algn = ALIGNMENTS[givenChoice(args, "align", ALIGNMENT_NAMES)];
	const items = textObjects().map((object) => ({ object }));
	changeBodies(items, (body) =>
		changeParagraphs(body, (properties) => withAttribute(properties, "algn", algn)),
	);
}

function alignVertically(args: Arguments): void {
	const anchor = ANCHORS[givenChoice(args, "align", ANCHOR_NAMES)];
	changeCells((cell) => withTextAttributes(cell, { anchor }));
}

function turnText(args: Arguments): void {
	const direction = givenChoice(args, "direction", DIRECTION_NAMES);
	// Text runs across where a cell tells nothing.
	const vert = direction === "horizontal" ? undefined : TEXT_DIRECTIONS[direction];
	changeCells((cell) => withCellAttributes(cell, { vert }));
}

// What the interface shows

/** The length that rows or columns of the cells acted on share, or null where they differ or there are none. */
function sharedLength(axis: GridAxis): number | null {
	const lengths = onlyTable()?.table?.[axis] ?? [];
	const line = axis === "rows" ? "row" : "column";
	const own = actedCells().map((cell) => lengths[cell[line] - 1]);
	return commonValue(own) ?? null;
}

/** The sizes that the Format Table pane shows, in points. Each is null where there is none, or cells differ in it. */
export function tableSizeShown() {
	const table = onlyTable();
	return {
		rowHeight: sharedLength("rows"),
		columnWidth: sharedLength("columns"),
		height: table?.height ?? null,
		width: table?.width ?? null,
		isLocked: table !== undefined && isAspectLocked(table),
	};
}

/** The choice of Cell Margins that has the margins given. */
function marginChoice(margins: Partial<Margins>): MarginChoice | undefined {
	return MARGIN_NAMES.find((name) =>
		MARGIN_SIDES.every((side) => {
			const margin = margins[side] ?? Number.NaN;
			return Math.abs(margin - CELL_MARGINS[name][side]) < SAME_MARGIN;
		}),
	);
}

/** How the text lies in the cells acted on, each part undefined where they differ. */
export function cellLayoutShown() {
	const cells = actedCells();
	const aligned = commonValue(
		cells.flatMap(({ text }) => text.paragraphs.map((paragraph) => paragraph.align)),
	);
	const anchor = commonValue(cells.map(({ text }) => text.anchor));
	const shared = MARGIN_SIDES.map((side) => {
		return [side, commonValue(cells.map(({ text }) => text.margins[side]))] as const;
	});
	const margins: Partial<Margins> = Object.fromEntries(shared);
	return {
		align: ALIGNMENT_NAMES.find((name) => ALIGNMENTS[name] === aligned),
		vertical: ANCHOR_NAMES.find((name) => ANCHORS[name] === anchor),
		direction: commonDirection(cells),
		margins,
		marginChoice: marginChoice(margins),
	};
}

/** A command that needs cells to act on, and so is disabled while the table is selected as an object. */
function onCells(run: Command["run"]): Command {
	return { run, disabled: () => editedCell() === undefined };
}

export const commands: Commands = {
	"table.cell-size": onCells(setCellSize),
	"table.size": { run: setTableSize, disabled: hasNoGrid },
	"table.distribute-rows": { run: () => distribute("rows"), disabled: hasNoGrid },
	"table.distribute-columns": { run: () => distribute("columns"), disabled: hasNoGrid },
	"table.cell-margins": onCells(setMargins),
	"table.align-text": onCells(alignText),
	"table.align-vertical": onCells(alignVertically),
	"table.text-direction": onCells(turnText),
};
