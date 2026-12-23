import type { Looks } from "./looks.ts";
import { layered, type Properties, propertiesOf } from "./properties.ts";
import type { TableBlock, TableCell, TableRow } from "./stories.ts";
import { readColour } from "./text-look.ts";
import type { Theme } from "./theme.ts";
import { pointsFromTwips } from "./units.ts";
import { childrenNamed, findChild, numberAttribute, type XmlElement } from "./xml.ts";

type Side = "top" | "bottom" | "left" | "right";
type Sides<Value> = Readonly<Record<Side, Value>>;

/** A line at the edge of a cell. */
interface CellBorder {
	/** Its w:val, such as single or dotted. */
	readonly style: string;
	readonly width: number;
	readonly colour: string;
}

export interface CellFrame {
	/** From the table's left edge. */
	readonly left: number;
	readonly width: number;
	readonly margins: Sides<number>;
	readonly borders: Sides<CellBorder | null>;
	readonly fill: string | null;
	/** Where its text stands: top, center or bottom. */
	readonly anchor: string;
}

interface RowFrame {
	readonly height: { readonly value: number; readonly exact: boolean };
	readonly cells: readonly CellFrame[];
}

/** The columns, margins and borders of a table. Lengths are points. */
export interface TableFrame {
	/** From the left edge of the column it is in. */
	readonly left: number;
	readonly width: number;
	readonly rows: readonly RowFrame[];
}

/** The names files give the left and right sides since they may also call them start and end. */
const OTHER_NAMES: Sides<string> = { top: "top", bottom: "bottom", left: "start", right: "end" };

const LEAST_COLUMN = 2;

function sideOf(holder: XmlElement | undefined, side: Side): XmlElement | undefined {
	return findChild(holder, `w:${side}`) ?? findChild(holder, `w:${OTHER_NAMES[side]}`);
}

function readBorder(border: XmlElement | undefined, theme: Theme): CellBorder | null {
	const style = border?.attributes["w:val"] ?? "nil";
	if (style === "nil" || style === "none") return null;
	const colour = readColour(border, { value: "color", theme: "themeColor" }, theme);
	const width = Math.max(0.25, numberAttribute(border, "w:sz", 4) / 8);
	return { style, width, colour: colour?.hex ?? "#000000" };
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

	constructor(table: TableBlock, looks: Looks, width: number) {
		const own = propertiesOf(findChild(table.element, "w:tblPr"));
		const style = own.get("w:tblStyle")?.attributes["w:val"];
		this.table = table;
		this.theme = looks.theme;
		this.properties = layered(looks.styles.table(style, "w:tblPr"), own);
		this.columns = this.readColumns(width);
	}

	private readColumns(width: number): number[] {
		const grid = childrenNamed(findChild(this.table.element, "w:tblGrid"), "w:gridCol");
		const columns = grid.map((each) => pointsFromTwips(numberAttribute(each, "w:w", 0)));
		const count = Math.max(
			1,
			...this.table.rows.map(({ cells }) => cells.reduce((total, { span }) => total + span, 0)),
		);
		const known = columns.length >= count && columns.every((each) => each > 0);
		if (!known) return Array.from({ length: count }, () => Math.max(LEAST_COLUMN, width / count));
		return columns.map((each) => Math.min(1584, Math.max(LEAST_COLUMN, each)));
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

	private borders(cell: XmlElement, edges: Sides<boolean>): Sides<CellBorder | null> {
		const own = findChild(cell, "w:tcPr/w:tcBorders");
		const shared = this.properties.get("w:tblBorders");
		return bySide((side) => {
			const inner = side === "top" || side === "bottom" ? "w:insideH" : "w:insideV";
			const around = edges[side] ? sideOf(shared, side) : findChild(shared, inner);
			return readBorder(sideOf(own, side) ?? around, this.theme);
		});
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
			width: Math.max(LEAST_COLUMN, width),
			margins: this.margins(element),
			borders: this.borders(element, edges),
			fill: readColour(shading, { value: "fill", theme: "themeFill" }, this.theme)?.hex ?? null,
			anchor: findChild(element, "w:tcPr/w:vAlign")?.attributes["w:val"] ?? "top",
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
				column += cell.span;
				return frame;
			}),
		};
	}

	read(room: number): TableFrame {
		const align = this.properties.get("w:jc")?.attributes["w:val"];
		const indent = pointsFromTwips(numberAttribute(this.properties.get("w:tblInd"), "w:w", 0));
		const spare = room - this.width;
		const share = { center: 0.5, right: 1, end: 1 }[align ?? ""];
		return {
			left: share === undefined ? indent : spare * share,
			width: this.width,
			rows: this.table.rows.map((row, index) => this.row(row, index)),
		};
	}
}

/** Reads where the cells of a table stand and what is drawn round them, in a column `width` wide. */
export function readTableFrame(table: TableBlock, looks: Looks, width: number): TableFrame {
	return new FrameReader(table, looks, width).read(width);
}
