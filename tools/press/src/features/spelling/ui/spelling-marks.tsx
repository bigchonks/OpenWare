import { createMemo, Index } from "solid-js";
import type { PlacedLine } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { errorAreas } from "../state.ts";
import "./spelling-marks.css";

/** Underlines the spelling errors in a line, each a group named after its word. */
export function SpellingMarks(props: { placed: PlacedLine }) {
	const areas = createMemo(() => errorAreas(props.placed));
	return (
		<Index each={areas()}>
			{(area) => (
				<fieldset
					class="spelling-marks__error"
					aria-label={area().name}
					style={{
						left: points(area().left),
						width: points(area().width),
						top: points(props.placed.box.line.baseline),
					}}
				/>
			)}
		</Index>
	);
}
