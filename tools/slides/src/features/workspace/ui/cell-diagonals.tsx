import { Show } from "solid-js";
import type { DrawnLine } from "../../../model/line.ts";
import type { DrawnCell } from "../../../model/table.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { strokeStyle } from "../logic/stroke-style.ts";
import "./cell-diagonals.css";

/** A line across a cell, from the height `from` on its left to `to` on its right. */
function Diagonal(props: { line: DrawnLine; from: string; to: string }) {
	const colour = () => props.line.colour ?? props.line.gradient?.stops[0]?.colour;
	return (
		<Show when={colour()}>
			{(shown) => (
				<line
					x1="0"
					y1={props.from}
					x2="100%"
					y2={props.to}
					style={{ stroke: cssColour(shown()), ...strokeStyle(props.line) }}
				/>
			)}
		</Show>
	);
}

/** The lines of a cell from corner to corner, where it has any. */
export function CellDiagonals(props: { diagonals: DrawnCell["diagonals"] }) {
	const hasAny = () => Object.values(props.diagonals).some(({ kind }) => kind !== "none");
	return (
		<Show when={hasAny()}>
			<svg class="cell-diagonals" aria-hidden="true">
				<Diagonal line={props.diagonals.down} from="0" to="100%" />
				<Diagonal line={props.diagonals.up} from="100%" to="0" />
			</svg>
		</Show>
	);
}
