import type { JSX } from "solid-js";
import { borderStrokes, diagonalStrokes } from "../../../model/border-strokes.ts";
import type { PlacedCell } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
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
		const { frame, left, top, height } = props.cell;
		return {
			left: points(left),
			top: points(top),
			width: points(frame.width),
			height: points(height),
			"background-color": frame.shading?.hex ?? undefined,
		};
	};
	const area = () => ({
		left: 0,
		top: 0,
		width: props.cell.frame.width,
		height: props.cell.height,
	});
	const strokes = () => {
		const { borders, diagonals } = props.cell.frame;
		return [...diagonalStrokes(area(), diagonals), ...borderStrokes(area(), borders)];
	};
	/** Where the page's corner is, from the cell's. */
	const origin = (): JSX.CSSProperties => ({
		left: points(-props.cell.left),
		top: points(-props.cell.top),
	});
	return (
		<div class="cell-view" style={style()} {...textBox(props.cell)}>
			<BorderLines area={area()} strokes={strokes()} />
			<div class="cell-view__text" style={origin()}>
				{props.children}
			</div>
		</div>
	);
}
