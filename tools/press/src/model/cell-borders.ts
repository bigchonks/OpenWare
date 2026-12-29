import { type Border, readBorder } from "./border.ts";
import { bySide, type Sides, sideOf } from "./cell-sides.ts";
import { type GridCell, gridOf } from "./grid-cells.ts";
import type { Looks } from "./looks.ts";
import type { TableBlock, TableCell } from "./stories.ts";
import { findChild, type XmlElement } from "./xml.ts";

type Side = keyof Sides<unknown>;

/** What gives borders their look. */
type BorderLooks = Pick<Looks, "styles" | "theme">;

/** What asks for a border, the later over the earlier where two cells share an edge. */
const STRENGTHS = ["nothing", "style", "part of the style", "table", "cell"] as const;

/** The border that a cell has at a side as far as itself goes, and what asks for it. */
interface Claim {
	readonly from: (typeof STRENGTHS)[number];
	readonly border: Border | null;
}

/** A cell with its row, from 0. */
interface PlacedCell extends GridCell {
	readonly row: number;
}

/** Borders that a table or a part of its style sets, and the edges of what they go round that a cell is at. */
interface SharedBorders {
	readonly borders: XmlElement | undefined;
	readonly edges: Sides<boolean>;
}

function isLevel(side: Side): boolean {
	return side === "top" || side === "bottom";
}

/** The border that a cell gets at a side from those around it and other cells: an outer one, or one between them. */
function sharedSide({ borders, edges }: SharedBorders, side: Side): XmlElement | undefined {
	if (edges[side]) return sideOf(borders, side);
	return findChild(borders, isLevel(side) ? "w:insideH" : "w:insideV");
}

/** The border on an edge between two cells, the first being above the other or left of it. */
function strongerOf(first: Claim, second: Claim): Claim {
	const difference = STRENGTHS.indexOf(first.from) - STRENGTHS.indexOf(second.from);
	if (difference !== 0) return difference > 0 ? first : second;
	return (second.border?.width ?? 0) > (first.border?.width ?? 0) ? second : first;
}

/** Reads the borders of one table's cells. */
class BorderReader {
	private readonly table: TableBlock;
	private readonly looks: BorderLooks;
	private readonly isApart: (row: number) => boolean;
	/** The number of columns of the table's grid. */
	private readonly columns: number;
	/** The borders that the table sets itself. */
	private readonly own: XmlElement | undefined;

	constructor(table: TableBlock, looks: BorderLooks, isApart: (row: number) => boolean) {
		this.table = table;
		this.looks = looks;
		this.isApart = isApart;
		this.columns = Math.max(0, ...gridOf(table).map((cells) => (cells.at(-1)?.right ?? -1) + 1));
		this.own = findChild(table.element, "w:tblPr/w:tblBorders");
	}

	/** The edges of the table that a cell is at: none for one that spacing keeps apart from them. */
	private edgesOf({ row, left, right }: PlacedCell): Sides<boolean> {
		const isTogether = !this.isApart(row);
		return {
			top: isTogether && row === 0,
			bottom: isTogether && row === this.table.rows.length - 1,
			left: isTogether && left === 0,
			right: isTogether && right >= this.columns - 1,
		};
	}

	/** The borders of the parts of the table's style that a cell shows, the strongest first. */
	private styledBorders({ cell }: PlacedCell): SharedBorders[] {
		const { styles } = this.looks;
		const { tableStyle } = cell.story;
		const parts = styles.partsOf(tableStyle).map(({ name, edges }) => ({
			borders: styles.tablePart(tableStyle?.id, name, "w:tcPr").get("w:tcBorders"),
			edges,
		}));
		return parts.reverse();
	}

	private claim(placed: PlacedCell, side: Side): Claim {
		const { theme, styles } = this.looks;
		const { element, story } = placed.cell;
		const edges = this.edgesOf(placed);
		const cell = sideOf(findChild(element, "w:tcPr/w:tcBorders"), side);
		if (cell !== undefined) return { from: "cell", border: readBorder(cell, theme) };
		const table = sharedSide({ borders: this.own, edges }, side);
		if (table !== undefined) return { from: "table", border: readBorder(table, theme) };
		for (const shared of this.styledBorders(placed)) {
			const part = sharedSide(shared, side);
			if (part !== undefined) return { from: "part of the style", border: readBorder(part, theme) };
		}
		// The borders of a table take the place of all that its style has for every cell.
		if (this.own !== undefined) return { from: "nothing", border: null };
		const borders = styles.table(story.tableStyle?.id, "w:tblPr").get("w:tblBorders");
		const style = sharedSide({ borders, edges }, side);
		if (style === undefined) return { from: "nothing", border: null };
		return { from: "style", border: readBorder(style, theme) };
	}

	/** The cells on the other side of a cell's edge. */
	private beyond({ row, left, right }: PlacedCell, side: Side): PlacedCell[] {
		const nextRow = { top: row - 1, bottom: row + 1, left: row, right: row }[side];
		if (this.isApart(row) || this.isApart(nextRow)) return [];
		const from = { top: left, bottom: left, left: left - 1, right: right + 1 }[side];
		const to = isLevel(side) ? right : from;
		return (gridOf(this.table)[nextRow] ?? [])
			.filter((each) => each.left <= to && each.right >= from)
			.map((each) => ({ ...each, row: nextRow }));
	}

	/** The border that a cell shows at a side. Where the cells beyond a long edge want different ones, each draws its own. */
	private borderAt(placed: PlacedCell, side: Side): Border | null {
		const own = this.claim(placed, side);
		const opposite = ({ top: "bottom", bottom: "top", left: "right", right: "left" } as const)[
			side
		];
		const isAfter = side === "bottom" || side === "right";
		const lines = this.beyond(placed, side).map((each) => {
			const other = this.claim(each, opposite);
			return (isAfter ? strongerOf(own, other) : strongerOf(other, own)).border;
		});
		const [line] = lines;
		if (line === undefined) return own.border;
		if (line === null || lines.includes(null)) return null;
		return isAfter ? { ...line, isReversed: true } : line;
	}

	read(): Map<TableCell, Sides<Border | null>> {
		return new Map(
			gridOf(this.table).flatMap((cells, row) =>
				cells.map((each) => {
					const placed = { ...each, row };
					return [each.cell, bySide((side) => this.borderAt(placed, side))] as const;
				}),
			),
		);
	}
}

/** The borders that the cells of a table show, the one on an edge that two share the same in both. `isApart` tells whether spacing keeps a row's cells apart. */
export function cellBorders(
	table: TableBlock,
	looks: BorderLooks,
	isApart: (row: number) => boolean,
): ReadonlyMap<TableCell, Sides<Border | null>> {
	return new BorderReader(table, looks, isApart).read();
}
