import { createMemo, Index } from "solid-js";
import type { PlacedLine } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { matchAreas } from "../state.ts";
import "./search-marks.css";

/** Highlights what the Navigation pane's search finds in a line. */
export function SearchMarks(props: { placed: PlacedLine }) {
	const areas = createMemo(() => matchAreas(props.placed));
	return (
		<Index each={areas()}>
			{(area) => (
				<span
					class="search-marks__match"
					aria-hidden="true"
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
