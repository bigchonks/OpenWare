import type { JSX } from "solid-js";
import type { PlacedCell } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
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

function half(border: Border): number {
	return (border?.width ?? 0) / 2;
}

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
		const { borders, fill } = frame;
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
	/** Where the page's corner is, from inside the borders. */
	const origin = (): JSX.CSSProperties => {
		const { frame, left, top } = props.cell;
		return {
			left: points(-left - half(frame.borders.left)),
			top: points(-top - half(frame.borders.top)),
		};
	};
	return (
		<div class="cell-view" style={style()} {...textBox(props.cell)}>
			<div class="cell-view__text" style={origin()}>
				{props.children}
			</div>
		</div>
	);
}
