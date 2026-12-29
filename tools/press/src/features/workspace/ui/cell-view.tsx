import { type JSX, Show } from "solid-js";
import { cellStrokes } from "../../../model/cell-drawing.ts";
import { CELL_SIDES } from "../../../model/cell-sides.ts";
import type { PlacedCell } from "../../../model/layout.ts";
import { endingSides } from "../../../model/pointed-cells.ts";
import { gridlines } from "../../../model/table-pen.ts";
import { points } from "../../../shared/points.ts";
import { turnStyle } from "../../../shared/turn-style.ts";
import { t } from "../../../text.ts";
import { BorderLines } from "./border-lines.tsx";
import "./cell-view.css";

/** What makes the element of a cell a text box of its own in the document's. */
function textBox({ row, column }: PlacedCell) {
	return {
		role: "textbox",
		tabindex: -1,
		"aria-multiline": true,
		"aria-label": t("tables.cell", { row, column }),
	} as const;
}

/** Dashed lines at the sides where a cell ends without a border, which show on the screen alone. */
function Gridlines(props: { cell: PlacedCell }) {
	const styles = () => {
		const { borders, gaps } = props.cell.frame;
		const ending = endingSides(props.cell);
		const isBare = (side: (typeof ending)[number]) =>
			borders[side] === null && ending.includes(side);
		return {
			"border-style": (["top", "right", "bottom", "left"] as const)
				.map((side) => (isBare(side) ? "dashed" : "none"))
				.join(" "),
			...Object.fromEntries(CELL_SIDES.map((side) => [side, points(gaps[side])])),
		};
	};
	return <span class="cell-view__gridlines" style={styles()} />;
}

/** A table's cell with its fill, its borders, each border's middle on the cell's edge, and its text, the children. */
export function CellView(props: { cell: PlacedCell; children: JSX.Element }) {
	const style = (): JSX.CSSProperties => {
		const { frame, left, top, height, turn } = props.cell;
		const { gaps } = frame;
		return {
			left: points(left),
			top: points(top),
			width: points(frame.width),
			height: points(height),
			padding: [gaps.top, gaps.right, gaps.bottom, gaps.left].map(points).join(" "),
			"background-color": frame.shading?.hex ?? undefined,
			...turnStyle(turn, props.cell),
		};
	};
	const area = () => ({
		left: 0,
		top: 0,
		width: props.cell.frame.width,
		height: props.cell.height,
	});
	/** Where the page's corner is, from the cell's, level again, as the lines have turns of their own. */
	const origin = (): JSX.CSSProperties => {
		const { left, top, turn } = props.cell;
		const back = turn && { ...turn, degrees: -turn.degrees };
		return { left: points(-left), top: points(-top), ...turnStyle(back) };
	};
	return (
		<div class="cell-view" style={style()} {...textBox(props.cell)}>
			<BorderLines area={area()} strokes={cellStrokes(props.cell.frame, area())} />
			<Show when={gridlines()}>
				<Gridlines cell={props.cell} />
			</Show>
			<div class="cell-view__text" style={origin()}>
				{props.children}
			</div>
		</div>
	);
}
