import { createMemo, Index } from "solid-js";
import type { PlacedLine } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { linkAreas } from "../state.ts";
import "./link-areas.css";

/** What shows a link's ScreenTip or address while the pointer rests on its text in a line. */
export function LinkAreas(props: { placed: PlacedLine }) {
	const areas = createMemo(() => linkAreas(props.placed));
	return (
		<Index each={areas()}>
			{(area) => (
				<span
					class="link-areas__area"
					title={area().tip}
					style={{
						left: points(area().left),
						width: points(area().width),
						height: points(props.placed.box.line.height),
					}}
				/>
			)}
		</Index>
	);
}
