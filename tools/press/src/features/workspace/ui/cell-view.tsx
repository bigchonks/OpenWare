import type { JSX } from "solid-js";
import { cellStrokes } from "../../../model/cell-drawing.ts";
import type { PlacedCell } from "../../../model/layout.ts";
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
			<div class="cell-view__text" style={origin()}>
				{props.children}
			</div>
		</div>
	);
}
