import { type Border, readBorder } from "./border.ts";
import type { Diagonals } from "./border-strokes.ts";
import { fittedColumns } from "./fitted-columns.ts";
import { cellOver, gridOf } from "./grid-cells.ts";
import type { Looks } from "./looks.ts";
import { layered, type Properties, propertiesOf } from "./properties.ts";
import { readShading, type Shading } from "./shading.ts";
import type { TableBlock, TableCell, TableRow } from "./stories.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "./table-limits.ts";
import type { AutoFit } from "./table-widths.ts";
import type { Theme } from "./theme.ts";
import { pointsFromTwips } from "./units.ts";
import { childrenNamed, findChild, numberAttribute, type XmlElement } from "./xml.ts";

type Side = "top" | "bottom" | "left" | "right";
type Sides<Value> = Readonly<Record<Side, Value>>;

export interface CellFrame {
	/** From the table's left edge. */
	readonly left: number;
	readonly width: number;
	readonly margins: Sides<number>;
	readonly borders: Sides<Border | null>;
	readonly diagonals: Diagonals;
	readonly shading: Shading | null;
	/** Where its text stands: top, center or bottom. */
	readonly anchor: string;
}

interface RowFrame {
	readonly height: { readonly value: number; readonly exact: boolean };
	readonly cells: readonly CellFrame[];
}

/** The columns, margins and borders of a table. Lengths are points. */
export interface TableFrame {
	readonly autofit: AutoFit;
	/** From the left edge of the column it is in. */
	readonly left: number;
	/** Whether that follows from how it is aligned in the column, rather than from its indent. */
	readonly isAligned: boolean;
	readonly width: number;
	/** The width of each column of its grid. */
	readonly columns: readonly number[];
	/** The width of the column of text it is in. */
	readonly room: number;
	readonly rows: readonly RowFrame[];
}

/** The names files give the left and right sides since they may also call them start and end. */
const OTHER_NAMES: Sides<string> = { top: "top", bottom: "bottom", left: "start", right: "end" };

/** The room for text in a column that fits its contents and holds none. */
const LEAST_TEXT = 6;

/** What a table is laid out in. */
interface TableRoom {
	/** The width of the column it is in. */
	readonly width: number;
	/** The width that the text of a cell takes when none of its lines wraps. */
	textWidth(cell: TableCell): number;
}

/** The width of a table that is a share of its column, as part of that, or undefined for another. */
function shareOf(width: XmlElement | undefined): number | undefined {
	const written = width?.attributes["w:w"] ?? "";
	const value = numberAttribute(width, "w:w", 0);
	const share = written.endsWith("%") ? value / 100 : value / 5000;
	const isShare = written.endsWith("%") || width?.attributes["w:type"] === "pct";
	return isShare && share > 0 ? share : undefined;
}

/** Whether a width is left to what stands in the table or cell. */
function isAutomatic(width: XmlElement | undefined): boolean {
	return width?.attributes["w:type"] === "auto";
}

function sideOf(holder: XmlElement | undefined, side: Side): XmlElement | undefined {
	return findChild(holder, `w:${side}`) ?? findChild(holder, `w:${OTHER_NAMES[side]}`);
}

function bySide<Value>(value: (side: Side) => Value): Sides<Value> {
	return { top: value("top"), bottom: value("bottom"), left: value("left"), right: value("right") };
}

/** Reads the frames of one table's cells. */
class FrameReader {
	private readonly table: TableBlock;
	private readonly theme: Theme;
	private readonly properties: Properties;
	private readonly columns: readonly number[];

	constructor(table: TableBlock, looks: Looks, room: TableRoom) {
		const own = propertiesOf(findChild(table.element, "w:tblPr"));
		const style = own.get("w:tblStyle")?.attributes["w:val"];
		this.table = table;
		this.theme = looks.theme;
		this.properties = layered(looks.styles.table(style, "w:tblPr"), own);
		this.columns = this.fitsContents ? this.fitColumns(room) : this.readColumns(room.width);
	}

	private get cells(): TableCell[] {
		return this.table.rows.flatMap((row) => row.cells);
	}

	/** Whether its columns are as wide as what they hold, as with AutoFit to contents. */
	private get fitsContents(): boolean {
		const isFixed = this.properties.get("w:tblLayout")?.attributes["w:type"] === "fixed";
		if (isFixed || !isAutomatic(this.properties.get("w:tblW"))) return false;
		return this.cells.every(({ element }) => isAutomatic(findChild(element, "w:tcPr/w:tcW")));
	}

	/** What its columns get their widths from. */
	private get autofit(): AutoFit {
		if (this.fitsContents) return "contents";
		return shareOf(this.properties.get("w:tblW")) === undefined ? "fixed" : "window";
	}

	/** The width that a cell asks of each column it spans. */
	private wantedBy(cell: TableCell, textWidth: TableRoom["textWidth"]): number[] {
		const { left, right } = this.margins(cell.element);
		const text = cell.continues ? 0 : textWidth(cell);
		const needed = left + right + Math.max(LEAST_TEXT, text);
		return Array.from({ length: cell.span }, () => needed / cell.span);
	}

	private fitColumns({ width, textWidth }: TableRoom): number[] {
		const wanted: number[] = [];
		for (const { cells } of this.table.rows) {
			const asked = cells.flatMap((cell) => this.wantedBy(cell, textWidth));
			for (const [column, needed] of asked.entries()) {
				wanted[column] = Math.max(wanted[column] ?? 0, needed);
			}
		}
		return fittedColumns(wanted, width);
	}

	private readColumns(width: number): number[] {
		const grid = childrenNamed(findChild(this.table.element, "w:tblGrid"), "w:gridCol");
		const columns = grid.map((each) => pointsFromTwips(numberAttribute(each, "w:w", 0)));
		const count = Math.max(
			1,
			...this.table.rows.map(({ cells }) => cells.reduce((total, { span }) => total + span, 0)),
		);
		const known = columns.length >= count && columns.every((each) => each > 0);
		if (!known) return Array.from({ length: count }, () => Math.max(LEAST_WIDTH, width / count));
		const share = shareOf(this.properties.get("w:tblW"));
		const written = columns.reduce((total, each) => total + each, 0);
		const scale = share === undefined ? 1 : (width * share) / written;
		return columns.map((each) => Math.min(MOST_WIDTH, Math.max(LEAST_WIDTH, each * scale)));
	}

	private get width(): number {
		return this.columns.reduce((total, each) => total + each, 0);
	}

	private margins(cell: XmlElement): Sides<number> {
		const own = findChild(cell, "w:tcPr/w:tcMar");
		const shared = this.properties.get("w:tblCellMar");
		return bySide((side) => {
			const usual = side === "left" || side === "right" ? 5.4 : 0;
			const margin = sideOf(own, side) ?? sideOf(shared, side);
			return margin === undefined ? usual : pointsFromTwips(numberAttribute(margin, "w:w", 0));
		});
	}

	private borders(cell: XmlElement, edges: Sides<boolean>): Sides<Border | null> {
		const own = findChild(cell, "w:tcPr/w:tcBorders");
		const shared = this.properties.get("w:tblBorders");
		return bySide((side) => {
			const inner = side === "top" || side === "bottom" ? "w:insideH" : "w:insideV";
			const around = edges[side] ? sideOf(shared, side) : findChild(shared, inner);
			return readBorder(sideOf(own, side) ?? around, this.theme);
		});
	}

	private diagonals(cell: XmlElement): Diagonals {
		const own = findChild(cell, "w:tcPr/w:tcBorders");
		return {
			down: readBorder(findChild(own, "w:tl2br"), this.theme),
			up: readBorder(findChild(own, "w:tr2bl"), this.theme),
		};
	}

	private cell(cell: TableCell, column: number, rowEdges: { top: boolean; bottom: boolean }) {
		const { element, span } = cell;
		const left = this.columns.slice(0, column).reduce((total, each) => total + each, 0);
		const width = this.columns
			.slice(column, column + span)
			.reduce((total, each) => total + each, 0);
		const edges = {
			...rowEdges,
			left: column === 0,
			right: column + span >= this.columns.length,
		};
		const shading = findChild(element, "w:tcPr/w:shd") ?? this.properties.get("w:shd");
		return {
			left,
			width: Math.max(LEAST_WIDTH, width),
			margins: this.margins(element),
			borders: this.borders(element, edges),
			diagonals: this.diagonals(element),
			shading: readShading(shading, this.theme),
			anchor: findChild(element, "w:tcPr/w:vAlign")?.attributes["w:val"] ?? "top",
		};
	}

	/** Whether the cell over a column of a row goes on the one above it, with no line between them. */
	private goesOn(row: number, column: number): boolean {
		return row > 0 && (cellOver(gridOf(this.table), row, column)?.cell.continues ?? false);
	}

	/** The borders of a cell in a row, without the lines that a cell merged down goes on over. */
	private openBorders(borders: CellFrame["borders"], row: number, column: number) {
		return {
			...borders,
			top: this.goesOn(row, column) ? null : borders.top,
			bottom: this.goesOn(row + 1, column) ? null : borders.bottom,
		};
	}

	private row({ element, cells }: TableRow, index: number): RowFrame {
		const height = findChild(element, "w:trPr/w:trHeight");
		let column = numberAttribute(findChild(element, "w:trPr/w:gridBefore"), "w:val", 0);
		const edges = { top: index === 0, bottom: index === this.table.rows.length - 1 };
		return {
			height: {
				value: pointsFromTwips(numberAttribute(height, "w:val", 0)),
				exact: height?.attributes["w:hRule"] === "exact",
			},
			cells: cells.map((cell) => {
				const frame = this.cell(cell, column, edges);
				const borders = this.openBorders(frame.borders, index, column);
				column += cell.span;
				return { ...frame, borders };
			}),
		};
	}

	read(room: number): TableFrame {
		const align = this.properties.get("w:jc")?.attributes["w:val"];
		const indent = pointsFromTwips(numberAttribute(this.properties.get("w:tblInd"), "w:w", 0));
		const spare = room - this.width;
		const share = { center: 0.5, right: 1, end: 1 }[align ?? ""];
		return {
			autofit: this.autofit,
			left: share === undefined ? indent : spare * share,
			isAligned: share !== undefined,
			width: this.width,
			columns: this.columns,
			room,
			rows: this.table.rows.map((row, index) => this.row(row, index)),
		};
	}
}

/** Reads where the cells of a table stand and what is drawn round them. */
export function readTableFrame(table: TableBlock, looks: Looks, room: TableRoom): TableFrame {
	return new FrameReader(table, looks, room).read(room.width);
}
