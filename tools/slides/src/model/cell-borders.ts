import { actedCells, actedRegion } from "./acted-cells.ts";
import { withCellElements } from "./cell-properties.ts";
import { CELL_LINES, tableElementOf } from "./table.ts";
import { type GridCell, type GridRegion, type LineRange, linesIn, readGrid } from "./table-grid.ts";
import type { Side } from "./table-style.ts";
import { childrenNamed, element, replaceElements, type XmlElement } from "./xml.ts";

/** Which sides of the cells a border goes along: `isEdge` tells whether a side is at the edge of all the cells acted on. */
type SideRule = (side: Side, isEdge: boolean) => boolean;

const isLevel = (side: Side) => side === "top" || side === "bottom";

/** What Table > Borders draws along the sides of the cells acted on, by the names that commands take. */
const SIDE_RULES = {
	"no-border": () => true,
	all: () => true,
	outside: (_, isEdge) => isEdge,
	inside: (_, isEdge) => !isEdge,
	top: (side, isEdge) => isEdge && side === "top",
	bottom: (side, isEdge) => isEdge && side === "bottom",
	left: (side, isEdge) => isEdge && side === "left",
	right: (side, isEdge) => isEdge && side === "right",
	"inside-horizontal": (side, isEdge) => !isEdge && isLevel(side),
	"inside-vertical": (side, isEdge) => !isEdge && !isLevel(side),
	"diagonal-down": () => false,
	"diagonal-up": () => false,
} as const satisfies Readonly<Record<string, SideRule>>;

export type BorderName = keyof typeof SIDE_RULES;

/** The borders in the order that menus list them. */
export const BORDER_NAMES = Object.keys(SIDE_RULES) as readonly BorderName[];

/** The elements of the diagonals that each border draws or takes away. */
const DIAGONALS: Partial<Readonly<Record<BorderName, readonly string[]>>> = {
	"no-border": ["a:lnTlToBr", "a:lnBlToTr"],
	"diagonal-down": ["a:lnTlToBr"],
	"diagonal-up": ["a:lnBlToTr"],
};

/** Where the cell beside another one lies, on each side of it. */
const BESIDE: Readonly<Record<Side, { readonly down: number; readonly across: number }>> = {
	left: { down: 0, across: -1 },
	right: { down: 0, across: 1 },
	top: { down: -1, across: 0 },
	bottom: { down: 1, across: 0 },
};

const SIDES = Object.keys(BESIDE) as readonly Side[];

function endOf({ start, size }: LineRange): number {
	return start + size;
}

/** The sides on which a cell or a place reaches the edge of a region. */
function edgesIn(inner: GridRegion, outer: GridRegion): Readonly<Record<Side, boolean>> {
	return {
		left: inner.columns.start === outer.columns.start,
		right: endOf(inner.columns) === endOf(outer.columns),
		top: inner.rows.start === outer.rows.start,
		bottom: endOf(inner.rows) === endOf(outer.rows),
	};
}

/** The names of the lines that cells are to have, by their a:tc. */
class CellLines {
	readonly names = new Map<XmlElement, Set<string>>();
	readonly #places: readonly (readonly XmlElement[])[];

	constructor(frame: XmlElement) {
		const rows = childrenNamed(tableElementOf(frame), "a:tr");
		this.#places = rows.map((row) => childrenNamed(row, "a:tc"));
	}

	/** Adds a line to the a:tc at a place, if there is one. */
	add(row: number, column: number, name: string): void {
		const cell = this.#places[row]?.[column];
		if (cell === undefined) return;
		const names = this.names.get(cell) ?? new Set();
		this.names.set(cell, names.add(name));
	}
}

/** Adds the lines along some sides of a cell, for each place that it covers, and for the cells beside it, which show the same lines there. */
function addSides(lines: CellLines, cell: GridCell, sides: readonly Side[]): void {
	for (const row of linesIn(cell.rows)) {
		for (const column of linesIn(cell.columns)) {
			const place = { rows: { start: row, size: 1 }, columns: { start: column, size: 1 } };
			const edges = edgesIn(place, cell);
			for (const side of sides) {
				const { name, opposite } = CELL_LINES[side];
				lines.add(row, column, name);
				const { down, across } = BESIDE[side];
				if (edges[side]) lines.add(row + down, column + across, CELL_LINES[opposite].name);
			}
		}
	}
}

/** The line of a cell that keeps its table's style from drawing one. */
function noLine(name: string): XmlElement {
	return element(name, { w: 12_700, cmpd: "sng" }, [element("a:noFill")]);
}

/** A table's graphic frame with a border along the cells acted on, whose lines `draw` makes by the names of their elements, or with no border. */
export function withBorders(
	frame: XmlElement,
	border: BorderName,
	draw: (name: string) => XmlElement,
): XmlElement {
	const grid = readGrid(frame);
	const region = actedRegion(grid);
	if (region === undefined) return frame;
	const acted = new Set(actedCells().map(({ source }) => source));
	const rule: SideRule = SIDE_RULES[border];
	const lines = new CellLines(frame);
	for (const cell of grid.cells.filter(({ source }) => acted.has(source))) {
		const edges = edgesIn(cell, region);
		addSides(
			lines,
			cell,
			SIDES.filter((side) => rule(side, edges[side])),
		);
		for (const name of DIAGONALS[border] ?? []) {
			lines.add(cell.rows.start, cell.columns.start, name);
		}
	}
	const make = border === "no-border" ? noLine : draw;
	const changed = [...lines.names].map(([cell, names]) => {
		return [cell, withCellElements(cell, [...names], [...names].map(make))] as const;
	});
	return replaceElements(frame, new Map(changed));
}
