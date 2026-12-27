import { Index } from "solid-js";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import type { Stretch } from "../logic/measured-table.ts";
import "./table-rulers.css";

function lengthText({ length }: Stretch): string {
	return t("ruler.length", { length: (length / POINTS_PER_CENTIMETRE).toFixed(2) });
}

/** A ruler along one edge of a page with the length of each stretch written on it. */
function Ruler(props: { axis: "across" | "down"; stretches: readonly Stretch[] }) {
	const place = ({ start, length }: Stretch) => {
		const [from, size] = props.axis === "across" ? ["left", "width"] : ["top", "height"];
		return { [from]: points(start), [size]: points(length) };
	};
	return (
		<div class={`table-rulers__ruler table-rulers__ruler--${props.axis}`}>
			<Index each={props.stretches}>
				{(stretch) => (
					<span class="table-rulers__part" style={place(stretch())}>
						{lengthText(stretch())}
					</span>
				)}
			</Index>
		</div>
	);
}

/** The rulers along the top and left edges of a page while a table's border is dragged: the width of each column and the height of each row. */
export function TableRulers(props: { columns: readonly Stretch[]; rows: readonly Stretch[] }) {
	return (
		<div aria-hidden="true">
			<Ruler axis="across" stretches={props.columns} />
			<Ruler axis="down" stretches={props.rows} />
		</div>
	);
}
