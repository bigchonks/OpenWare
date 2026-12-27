import { createSignal, Show } from "solid-js";
import { points } from "../../../shared/points.ts";
import { CornerHandles } from "../../../shared/ui/corner-handles.tsx";
import { PointedLayer } from "../../../shared/ui/pointed-layer.tsx";
import { t } from "../../../text.ts";
import { borderNear, measures, type PointedBorder } from "../state.ts";
import { TableRulers } from "./table-rulers.tsx";
import "./table-sizing.css";

/** What gives the pointer over a border the shape that tells it can be dragged. */
function BorderGrip(props: { border: PointedBorder }) {
	const isColumn = () => props.border.border === "column";
	return (
		<span
			class="table-sizing__grip"
			classList={{
				"table-sizing__grip--column": isColumn(),
				"table-sizing__grip--row": !isColumn(),
			}}
			style={{
				left: points(props.border.left),
				top: points(props.border.top),
				[isColumn() ? "height" : "width"]: points(props.border.length),
			}}
		/>
	);
}

/** What sizes the tables of a page with the pointer: a handle at the corner of the one that the cursor or the pointer is in, and the border under the pointer. */
export function TableSizing(props: { page: number }) {
	const [pointed, setPointed] = createSignal<PointedBorder | undefined>();
	const measured = () => {
		const shown = measures();
		return shown?.page === props.page ? shown : undefined;
	};
	return (
		<PointedLayer
			class="table-sizing"
			onPoint={(place) => setPointed(() => place && borderNear(props.page, place))}
		>
			<Show when={pointed()}>{(border) => <BorderGrip border={border()} />}</Show>
			<Show when={measured()}>
				{(shown) => <TableRulers columns={shown().columns} rows={shown().rows} />}
			</Show>
			<CornerHandles
				page={props.page}
				kind="resize"
				nameOf={(number) => t("table-handles.resize", { number })}
			/>
		</PointedLayer>
	);
}
