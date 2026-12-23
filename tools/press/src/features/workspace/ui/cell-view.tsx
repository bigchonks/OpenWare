import type { JSX } from "solid-js";
import type { PlacedCell } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import "./cell-view.css";

type Border = PlacedCell["frame"]["borders"]["top"];

const STYLES: Readonly<Record<string, string>> = {
	double: "double",
	dotted: "dotted",
	dashed: "dashed",
	dashSmallGap: "dashed",
	dotDash: "dashed",
	dotDotDash: "dashed",
};

function line(border: Border): string {
	if (border === null) return "none";
	return `${points(border.width)} ${STYLES[border.style] ?? "solid"} ${border.colour}`;
}

/** The fill and the borders of a table's cell, each border's middle on the cell's edge. */
export function CellView(props: { cell: PlacedCell }) {
	const style = (): JSX.CSSProperties => {
		const { frame, left, top, height } = props.cell;
		const { borders, fill } = frame;
		const half = (border: Border) => (border?.width ?? 0) / 2;
		return {
			left: points(left - half(borders.left)),
			top: points(top - half(borders.top)),
			width: points(frame.width + half(borders.left) + half(borders.right)),
			height: points(height + half(borders.top) + half(borders.bottom)),
			"background-color": fill ?? undefined,
			"border-top": line(borders.top),
			"border-bottom": line(borders.bottom),
			"border-left": line(borders.left),
			"border-right": line(borders.right),
		};
	};
	return <div class="cell-view" style={style()} />;
}
