import { For, Index, type JSX, Show } from "solid-js";
import type { DrawnFill } from "../../../model/fill.ts";
import { imageUrl } from "../../../model/image-url.ts";
import { editedCell, editedTable, selectedCells } from "../../../model/object-selection.ts";
import type { DrawnCell, DrawnTable } from "../../../model/table.ts";
import { shownCells } from "../../../model/table-cells.ts";
import { gridlines } from "../../../model/table-tools.ts";
import { t } from "../../../text.ts";
import { backgroundStyle } from "../logic/background-style.ts";
import { borderStyle } from "../logic/border-style.ts";
import { CellDiagonals } from "./cell-diagonals.tsx";
import { CellFace } from "./cell-face.tsx";
import { ObjectText } from "./object-text.tsx";
import "./table-view.css";

const EDGES = ["top", "right", "bottom", "left"] as const;

/** What gridlines are drawn in where cells have no border. */
const GRIDLINE = "var(--openware-text-muted)";

/** A fill as the CSS of a box. */
function fillStyle(fill: DrawnFill): JSX.CSSProperties {
	return backgroundStyle(fill, fill.image === null ? undefined : imageUrl(fill.image));
}

/** Whether a cell's fill takes more to draw than a background. */
function hasFace({ fill, bevel }: DrawnCell): boolean {
	return bevel !== null || fill.pattern !== null || (fill.layout?.tile ?? null) !== null;
}

/** Where a cell lies in the grid, and what fills it. */
function cellStyle(cell: DrawnCell): JSX.CSSProperties {
	const { row, column, rowSpan, columnSpan, fill } = cell;
	return {
		"grid-row": `${row} / span ${rowSpan}`,
		"grid-column": `${column} / span ${columnSpan}`,
		...(hasFace(cell) ? {} : fillStyle(fill)),
	};
}

/** A cell of a table, holding its text. In the slide editor it is a text box named after its place. */
function CellView(props: {
	cell: DrawnCell;
	editing: boolean;
	isEdited: boolean;
	isSelected: boolean;
}) {
	const gridline = () => (props.editing && gridlines() ? GRIDLINE : undefined);
	const label = () => t("table.cell", { row: props.cell.row, column: props.cell.column });
	return (
		<div
			class="table-view__cell"
			classList={{ "table-view__cell--selected": props.isSelected }}
			data-cell={props.editing ? `${props.cell.row} ${props.cell.column}` : undefined}
			style={cellStyle(props.cell)}
		>
			<Show when={hasFace(props.cell)}>
				<CellFace cell={props.cell} background={fillStyle(props.cell.fill)} />
			</Show>
			<ObjectText
				text={props.cell.text}
				room={props.cell}
				prompt={undefined}
				label={props.editing ? label() : undefined}
				isEdited={props.isEdited}
				isUpsideDown={false}
			/>
			<span class="table-view__borders" style={borderStyle(props.cell.borders, gridline())} />
			<CellDiagonals diagonals={props.cell.diagonals} />
		</div>
	);
}

/** The cells of a table, at one pixel per point. With `editing`, as in the slide editor, each is a text box, and the table is moved by its edges. */
export function TableView(props: { name: string; table: DrawnTable; editing: boolean }) {
	const isInTable = () => props.editing && editedTable()?.object.name === props.name;
	const edited = () => (isInTable() ? editedCell() : undefined);
	const selected = () => new Set(isInTable() ? selectedCells() : []);
	const layout = (): JSX.CSSProperties => ({
		...fillStyle(props.table.background),
		"grid-template-columns": props.table.columns.map((width) => `${width}px`).join(" "),
		"grid-template-rows": props.table.rows.map((height) => `minmax(${height}px, auto)`).join(" "),
	});
	return (
		<div class="table-view" style={layout()}>
			{/* By index, so that a cell keeps its element, and the focus in it, as its text changes. */}
			<Index each={shownCells(props.table)}>
				{(cell) => (
					<CellView
						cell={cell()}
						editing={props.editing}
						isEdited={cell() === edited()}
						isSelected={selected().has(cell())}
					/>
				)}
			</Index>
			<Show when={props.editing}>
				<For each={EDGES}>
					{(edge) => <span class={`table-view__edge table-view__edge--${edge}`} />}
				</For>
			</Show>
		</div>
	);
}
