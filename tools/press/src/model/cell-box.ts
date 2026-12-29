import { NO_SHADING } from "./box-elements.ts";
import type { BoxChange, BoxLook, BoxSide, SideLine, SideLook } from "./box-sides.ts";
import type { CellSide } from "./cell-sides.ts";
import { changeProperties, type ParagraphChange } from "./change-paragraphs.ts";
import { cellOver, type Grid, type GridCell, gridOf } from "./grid-cells.ts";
import type { Looks } from "./looks.ts";
import { withProperty } from "./properties.ts";
import type { TableBlock, TableCell } from "./stories.ts";
import { type CellFrame, readTableFrame } from "./table-frame.ts";
import type { GridArea } from "./table-grid.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;

/** The names of a cell's borders that files may give the left and right ones since. */
const OTHER_NAMES: Readonly<Record<string, string>> = { "w:left": "w:start", "w:right": "w:end" };

/** The order the schema gives the borders of a cell. */
const ORDER = [
	...["w:top", "w:start", "w:left", "w:bottom", "w:end", "w:right"],
	...["w:insideH", "w:insideV", "w:tl2br", "w:tr2bl"],
];

const DIAGONALS = [
	["diagonal-down", "w:tl2br", "down"],
	["diagonal-up", "w:tr2bl", "up"],
] as const;

/** An edge of a cell, and the cells on the other side of it that reach no further than it does. */
interface CellEdge {
	readonly cell: TableCell;
	readonly side: CellSide;
	/** Which border of the cells together it is part of. */
	readonly name: BoxSide;
	readonly beyond: readonly TableCell[];
}

/** The cells of a row that stand inside some columns. */
function cellsBetween(grid: Grid, row: number, { left, right }: GridCell): TableCell[] {
	const inside = (grid[row] ?? []).filter((each) => left <= each.left && each.right <= right);
	return inside.map(({ cell }) => cell);
}

/** The edges above and below a cell, but for those that a cell merged down goes on over. */
function levelEdges(grid: Grid, row: number, placed: GridCell, area: GridArea): CellEdge[] {
	const { cell, left } = placed;
	const top: CellEdge = {
		...{ cell, side: "top", beyond: cellsBetween(grid, row - 1, placed) },
		name: row === area.top ? "top" : "inside-horizontal",
	};
	const bottom: CellEdge = {
		...{ cell, side: "bottom", beyond: cellsBetween(grid, row + 1, placed) },
		name: row === area.bottom ? "bottom" : "inside-horizontal",
	};
	const goesOn = cellOver(grid, row + 1, left)?.cell.continues ?? false;
	return [...(cell.continues ? [] : [top]), ...(goesOn ? [] : [bottom])];
}

/** The edges at the left and right of a cell. */
function uprightEdges(grid: Grid, row: number, placed: GridCell, area: GridArea): CellEdge[] {
	const { cell, left, right } = placed;
	const beside = (column: number) => {
		const found = cellOver(grid, row, column);
		return found === undefined ? [] : [found.cell];
	};
	return [
		{
			...{ cell, side: "left", beyond: beside(left - 1) },
			name: left <= area.left ? "left" : "inside-vertical",
		},
		{
			...{ cell, side: "right", beyond: beside(right + 1) },
			name: right >= area.right || beside(right + 1).length === 0 ? "right" : "inside-vertical",
		},
	];
}

/** The cells that reach into an area of a table, the parts of merged ones too, each with its row. */
function cellsInside(grid: Grid, area: GridArea): { row: number; placed: GridCell }[] {
	return grid
		.slice(area.top, area.bottom + 1)
		.flatMap((cells, below) =>
			cells
				.filter(({ left, right }) => left <= area.right && right >= area.left)
				.map((placed) => ({ row: area.top + below, placed })),
		);
}

function edgesInside(grid: Grid, area: GridArea): CellEdge[] {
	return cellsInside(grid, area).flatMap(({ row, placed }) => [
		...levelEdges(grid, row, placed, area),
		...uprightEdges(grid, row, placed, area),
	]);
}

/** What is drawn round each cell. The widths of the columns, which nothing asks for here, are not worked out. */
function framesOf(table: TableBlock, looks: Looks): ReadonlyMap<TableCell, CellFrame> {
	const { rows } = readTableFrame(table, looks, {
		width: 0,
		cellWidth: () => 0,
		leastWidth: () => 0,
	});
	return new Map(
		table.rows.flatMap(({ cells }, row) =>
			cells.flatMap((cell, at) => {
				const frame = rows[row]?.cells[at];
				return frame === undefined ? [] : [[cell, frame] as const];
			}),
		),
	);
}

/** The first of some borders where all of them show, or null. */
function sharedLine(lines: readonly (SideLook | null | undefined)[]): SideLook | null {
	return lines.every((line) => line) ? (lines[0] ?? null) : null;
}

/** What is drawn round the cells in an area together and behind each of them. */
export function cellBoxes(table: TableBlock, area: GridArea, looks: Looks): BoxLook[] {
	const grid = gridOf(table);
	const frames = framesOf(table, looks);
	const lineAt = ({ cell, side, beyond }: CellEdge) => {
		const across = beyond.map((each) => frames.get(each)?.borders[OPPOSITE[side]]);
		return frames.get(cell)?.borders[side] ?? across.find((line) => line);
	};
	const cells = cellsInside(grid, area).map(({ placed }) => frames.get(placed.cell));
	const byName = Map.groupBy(edgesInside(grid, area), ({ name }) => name);
	const sides = new Map<BoxSide, SideLook | null>(
		[...byName].map(([name, edges]) => [name, sharedLine(edges.map(lineAt))]),
	);
	for (const [name, , way] of DIAGONALS) {
		sides.set(name, sharedLine(cells.map((frame) => frame?.diagonals[way])));
	}
	return cells.map((frame) => ({ sides, shading: frame?.shading ?? null }));
}

/** The lines that a cell gets, or loses where null, by the names of their elements. */
type CellLines = Map<string, SideLine | null>;

/** A cell's own properties, a w:tcPr, with some of its borders changed. One that goes is written as none, whatever its table says. */
function withLines(own: XmlElement, lines: CellLines): XmlElement {
	const before = findChild(own, "w:tcBorders") ?? element("w:tcBorders");
	const replaced = new Set([...lines.keys()].flatMap((name) => [name, OTHER_NAMES[name] ?? name]));
	const kept = childElements(before).filter(({ name }) => !replaced.has(name));
	const added = [...lines].map(([name, line]) => element(name, line ?? { "w:val": "nil" }));
	const borders = [...kept, ...added].sort(
		(one, other) => ORDER.indexOf(one.name) - ORDER.indexOf(other.name),
	);
	return withProperty(own, withChildren(before, borders));
}

/** What a change to the borders of the cells in some areas makes of each cell on either side of them. */
function changedLines(
	grid: Grid,
	areas: readonly GridArea[],
	sides: ReadonlyMap<BoxSide, SideLine | null>,
): Map<TableCell, CellLines> {
	const changed = new Map<TableCell, CellLines>();
	const put = (cell: TableCell, name: string, line: SideLine | null) => {
		const lines: CellLines = changed.get(cell) ?? new Map();
		changed.set(cell, lines.set(name, line));
	};
	for (const { cell, side, name, beyond } of areas.flatMap((area) => edgesInside(grid, area))) {
		const line = sides.get(name);
		if (line === undefined) continue;
		put(cell, `w:${side}`, line);
		for (const each of beyond) put(each, `w:${OPPOSITE[side]}`, line);
	}
	const inside = areas.flatMap((area) => cellsInside(grid, area));
	for (const [side, name] of DIAGONALS) {
		const line = sides.get(side);
		if (line === undefined) continue;
		for (const { placed } of inside) put(placed.cell, name, line);
	}
	return changed;
}

/** What a change makes of the cells in each of some areas of a table, and of those beside them that share their edges. */
export function cellBoxChanges(
	table: TableBlock,
	areas: readonly GridArea[],
	{ sides = new Map(), shading }: BoxChange,
): Map<TableCell, ParagraphChange> {
	const grid = gridOf(table);
	const lines = changedLines(grid, areas, sides);
	const inside = new Set(
		areas.flatMap((area) => cellsInside(grid, area)).map(({ placed }) => placed.cell),
	);
	const filled = shading === undefined ? [] : inside;
	const cells = new Set([...lines.keys(), ...filled]);
	const change = (cell: TableCell) => (own: XmlElement) => {
		const ofCell = lines.get(cell);
		const bordered = ofCell === undefined ? own : withLines(own, ofCell);
		if (shading === undefined || !inside.has(cell)) return bordered;
		return withProperty(bordered, shading ?? NO_SHADING);
	};
	return new Map(
		[...cells].map((cell) => [cell, (before) => changeProperties(before, change(cell), "w:tcPr")]),
	);
}
