import { type Border, readBorder } from "./border.ts";
import type { Diagonals } from "./border-strokes.ts";
import { cellBorders } from "./cell-borders.ts";
import { readCellDirection } from "./cell-direction.ts";
import { bySide, readMargins, type Sides, sideOf } from "./cell-sides.ts";
import { fittedColumns } from "./fitted-columns.ts";
import { cellOver, cellWithText, gridOf } from "./grid-cells.ts";
import type { Looks } from "./looks.ts";
import { isOn, layered, type Properties, propertiesOf } from "./properties.ts";
import { readShading, type Shading } from "./shading.ts";
import type { TableBlock, TableCell, TableRow } from "./stories.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "./table-limits.ts";
import type { AutoFit } from "./table-widths.ts";
import type { TextDirection } from "./text-body.ts";
import { pointsFromTwips } from "./units.ts";
import { widenedColumns } from "./widened-columns.ts";
import { childrenNamed, findChild, numberAttribute, type XmlElement } from "./xml.ts";

export interface CellFrame {
	/** From the table's left edge. */
	readonly left: number;
	readonly width: number;
	/** How far its text stays from its sides, the spacing between cells included. */
	readonly margins: Sides<number>;
	/** The room that the spacing between cells leaves free at its sides. */
	readonly gaps: Sides<number>;
	readonly borders: Sides<Border | null>;
	/** The borders of the table at its sides, where the spacing between cells parts them from its own. */
	readonly outline: Sides<Border | null>;
	readonly diagonals: Diagonals;
	readonly shading: Shading | null;
	/** Where its text stands: top, center or bottom. */
	readonly anchor: string;
	readonly direction: TextDirection;
	/** Whether the characters of each paragraph fill its width. */
	readonly fitsText: boolean;
}

/** What a cell is laid out with besides its own settings. */
interface CellPlace {
	/** The first column of the grid that it covers. */
	readonly column: number;
	/** The edges of the table that it is at. */
	readonly edges: Sides<boolean>;
	/** The room that it leaves free at each side. */
	readonly spacing: number;
	/** The lines round it. */
	readonly borders: Sides<Border | null>;
}

interface RowFrame {
	readonly height: { readonly value: number; readonly exact: boolean };
	/** Whether no page ends inside it unless it is higher than one. */
	readonly staysWhole: boolean;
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
	/** How many rows from the first on show again at the top of each page that it goes on to. */
	readonly headerRows: number;
}

const NO_EDGES: Sides<boolean> = { top: false, bottom: false, left: false, right: false };
const NO_BORDERS: Sides<null> = { top: null, bottom: null, left: null, right: null };

/** The room for text in a column that fits its contents and holds none. */
const LEAST_TEXT = 6;

/** What a table is laid out in. */
interface TableRoom {
	/** The width of the column it is in. */
	readonly width: number;
	/** The width that what a cell holds takes when none of its lines wraps. */
	cellWidth(cell: TableCell): number;
	/** The width that what a cell holds needs so that no line ends inside a word, nor anywhere in a cell whose text does not wrap. */
	leastWidth(cell: TableCell): number;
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

/** The most room that the spacing between cells takes at each side of one, in points. */
const MOST_SPACING = 132;

/** The room that the spacing between cells leaves at each side of one, as a w:tblCellSpacing tells. */
export function readSpacing(spacing: XmlElement | undefined): number {
	const points = pointsFromTwips(numberAttribute(spacing, "w:w", 0));
	return Math.min(MOST_SPACING, Math.max(0, points));
}

/** Whether the columns of a table with the settings `properties` may get wider than they are set to. */
export function resizesToFit(properties: Properties): boolean {
	return properties.get("w:tblLayout")?.attributes["w:type"] !== "fixed";
}

/** How many of some rows from the first on are to show again on each page. */
function countHeaderRows(rows: readonly TableRow[]): number {
	const first = rows.findIndex(({ element }) => !isOn(findChild(element, "w:trPr/w:tblHeader")));
	return first < 0 ? rows.length : first;
}

/** What is in force of the settings of a table, its style's and its own. */
export function tableProperties({ element }: TableBlock, looks: Looks): Properties {
	const own = propertiesOf(findChild(element, "w:tblPr"));
	const style = own.get("w:tblStyle")?.attributes["w:val"];
	return layered(looks.styles.table(style, "w:tblPr"), own);
}

/** Reads the frames of one table's cells. */
class FrameReader {
	private readonly table: TableBlock;
	private readonly looks: Looks;
	private readonly properties: Properties;
	private readonly columns: readonly number[];

	constructor(table: TableBlock, looks: Looks, room: TableRoom) {
		this.table = table;
		this.looks = looks;
		this.properties = tableProperties(table, looks);
		this.columns = this.fitsContents ? this.fitColumns(room) : this.setColumns(room);
	}

	private get cells(): TableCell[] {
		return this.table.rows.flatMap((row) => row.cells);
	}

	/** Whether its columns are as wide as what they hold, as with AutoFit to contents. */
	private get fitsContents(): boolean {
		const isAuto = isAutomatic(this.properties.get("w:tblW"));
		if (!resizesToFit(this.properties) || !isAuto) return false;
		return this.cells.every(({ element }) => isAutomatic(findChild(element, "w:tcPr/w:tcW")));
	}

	/** What its columns get their widths from. */
	private get autofit(): AutoFit {
		if (this.fitsContents) return "contents";
		return shareOf(this.properties.get("w:tblW")) === undefined ? "fixed" : "window";
	}

	/** The width that a cell of a row asks of each column it spans, for what it holds to be as wide as `widthOf` tells. */
	private wantedBy(cell: TableCell, spacing: number, widthOf: TableRoom["cellWidth"]): number[] {
		const { left, right } = this.margins(cell.element, spacing);
		const text = cell.continues ? 0 : widthOf(cell);
		const needed = left + right + Math.max(LEAST_TEXT, text);
		return Array.from({ length: cell.span }, () => needed / cell.span);
	}

	/** The width that each column needs for all its cells. */
	private wantedColumns(widthOf: TableRoom["cellWidth"]): number[] {
		const wanted: number[] = [];
		for (const { element, cells } of this.table.rows) {
			const spacing = this.spacing(element);
			const asked = cells.flatMap((cell) => this.wantedBy(cell, spacing, widthOf));
			for (const [column, needed] of asked.entries()) {
				wanted[column] = Math.max(wanted[column] ?? 0, needed);
			}
		}
		return wanted;
	}

	private fitColumns({ width, cellWidth }: TableRoom): number[] {
		return fittedColumns(this.wantedColumns(cellWidth), width);
	}

	/** The columns as wide as they are set to, or wider where the table resizes to fit a long word. */
	private setColumns({ width, leastWidth }: TableRoom): number[] {
		const columns = this.readColumns(width);
		if (!resizesToFit(this.properties)) return columns;
		return widenedColumns(columns, this.wantedColumns(leastWidth), width);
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

	/** The room that the cells of a row leave free at each side. */
	private spacing(row: XmlElement): number {
		const own = findChild(row, "w:trPr/w:tblCellSpacing");
		return readSpacing(own ?? this.properties.get("w:tblCellSpacing"));
	}

	private margins(cell: XmlElement, spacing: number): Sides<number> {
		const own = findChild(cell, "w:tcPr/w:tcMar");
		const margins = readMargins(own, this.properties.get("w:tblCellMar"));
		return bySide((side) => margins[side] + spacing);
	}

	/** The borders of the table at the edges that a cell is at. */
	private outline(edges: Sides<boolean>): Sides<Border | null> {
		const shared = this.properties.get("w:tblBorders");
		return bySide((side) =>
			edges[side] ? readBorder(sideOf(shared, side), this.looks.theme) : null,
		);
	}

	/** The lines round each cell, but for what a cell merged down goes on over. */
	private readBorders(): ReadonlyMap<TableCell, Sides<Border | null>> {
		const { rows } = this.table;
		return cellBorders(this.table, this.looks, (row) => {
			const element = rows[row]?.element;
			return element !== undefined && this.spacing(element) > 0;
		});
	}

	/** What fills a cell: its own shading or that of its table's style. The parts of a cell merged down are filled as its first one. */
	private shading(cell: TableCell): Shading | null {
		const place = cell.story.where;
		const first =
			cell.continues && place !== null && "row" in place
				? cellWithText(this.table, place.row, place.column)?.cell
				: undefined;
		const shown = this.cellProperties(first ?? cell).get("w:shd");
		return readShading(shown ?? this.properties.get("w:shd"), this.looks.theme);
	}

	/** What is in force of the settings of a cell, its table's style's and its own. */
	private cellProperties({ element, story }: TableCell): Properties {
		const own = propertiesOf(findChild(element, "w:tcPr"));
		return layered(this.looks.styles.cell(story.tableStyle, "w:tcPr"), own);
	}

	private diagonals(cell: XmlElement): Diagonals {
		const own = findChild(cell, "w:tcPr/w:tcBorders");
		return {
			down: readBorder(findChild(own, "w:tl2br"), this.looks.theme),
			up: readBorder(findChild(own, "w:tr2bl"), this.looks.theme),
		};
	}

	private cell(cell: TableCell, { column, edges, spacing, borders }: CellPlace): CellFrame {
		const { element, span } = cell;
		const shown = this.cellProperties(cell);
		const isApart = spacing > 0;
		const left = this.columns.slice(0, column).reduce((total, each) => total + each, 0);
		const width = this.columns
			.slice(column, column + span)
			.reduce((total, each) => total + each, 0);
		return {
			left,
			width: Math.max(LEAST_WIDTH, width),
			margins: this.margins(element, spacing),
			gaps: bySide(() => spacing),
			borders,
			// Cells apart from each other have the inner borders all round, and the table its own round them all.
			outline: this.outline(isApart ? edges : NO_EDGES),
			diagonals: this.diagonals(element),
			shading: this.shading(cell),
			anchor: shown.get("w:vAlign")?.attributes["w:val"] ?? "top",
			direction: readCellDirection(element),
			fitsText: isOn(shown.get("w:tcFitText")),
		};
	}

	/** Whether the cell over a column of a row goes on the one above it, with no line between them. */
	private goesOn(row: number, column: number): boolean {
		return row > 0 && (cellOver(gridOf(this.table), row, column)?.cell.continues ?? false);
	}

	/** The frame of a cell in a row, without the lines and the gaps that a cell merged down goes on over. */
	private opened(frame: CellFrame, row: number, column: number): CellFrame {
		const top = this.goesOn(row, column) ? { borders: { top: null }, gaps: { top: 0 } } : {};
		const bottom = this.goesOn(row + 1, column)
			? { borders: { bottom: null }, gaps: { bottom: 0 } }
			: {};
		return {
			...frame,
			borders: { ...frame.borders, ...top.borders, ...bottom.borders },
			gaps: { ...frame.gaps, ...top.gaps, ...bottom.gaps },
		};
	}

	private row(
		{ element, cells }: TableRow,
		index: number,
		borders: ReturnType<FrameReader["readBorders"]>,
	): RowFrame {
		const height = findChild(element, "w:trPr/w:trHeight");
		let column = numberAttribute(findChild(element, "w:trPr/w:gridBefore"), "w:val", 0);
		const spacing = this.spacing(element);
		const edgesOf = (span: number): Sides<boolean> => ({
			top: index === 0,
			bottom: index === this.table.rows.length - 1,
			left: column === 0,
			right: column + span >= this.columns.length,
		});
		const isExact = height?.attributes["w:hRule"] === "exact";
		return {
			height: { value: pointsFromTwips(numberAttribute(height, "w:val", 0)), exact: isExact },
			staysWhole: isExact || isOn(findChild(element, "w:trPr/w:cantSplit")),
			cells: cells.map((cell) => {
				const frame = this.cell(cell, {
					column,
					edges: edgesOf(cell.span),
					spacing,
					borders: borders.get(cell) ?? NO_BORDERS,
				});
				const opened = this.opened(frame, index, column);
				column += cell.span;
				return opened;
			}),
		};
	}

	read(room: number): TableFrame {
		const align = this.properties.get("w:jc")?.attributes["w:val"];
		const indent = pointsFromTwips(numberAttribute(this.properties.get("w:tblInd"), "w:w", 0));
		const spare = room - this.width;
		const share = { center: 0.5, right: 1, end: 1 }[align ?? ""];
		const borders = this.readBorders();
		return {
			autofit: this.autofit,
			left: share === undefined ? indent : spare * share,
			isAligned: share !== undefined,
			width: this.width,
			columns: this.columns,
			room,
			rows: this.table.rows.map((row, index) => this.row(row, index, borders)),
			headerRows: countHeaderRows(this.table.rows),
		};
	}
}

/** Reads where the cells of a table stand and what is drawn round them. */
export function readTableFrame(table: TableBlock, looks: Looks, room: TableRoom): TableFrame {
	return new FrameReader(table, looks, room).read(room.width);
}
