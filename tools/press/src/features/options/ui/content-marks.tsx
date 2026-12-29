import { createMemo, Index } from "solid-js";
import { bookmarkBrackets, shadedAreas } from "../../../model/content-marks.ts";
import type { PlacedLine } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import "./content-marks.css";

/** The shading of fields and the brackets of bookmarks in a line, as the options show them. */
export function ContentMarks(props: { placed: PlacedLine }) {
	const areas = createMemo(() => shadedAreas(props.placed));
	const brackets = createMemo(() => bookmarkBrackets(props.placed));
	const height = () => points(props.placed.box.line.height);
	return (
		<>
			<Index each={areas()}>
				{(area) => (
					<span
						class="content-marks__field"
						aria-hidden="true"
						style={{ left: points(area().left), width: points(area().width), height: height() }}
					/>
				)}
			</Index>
			<Index each={brackets()}>
				{(bracket) => (
					<span
						class="content-marks__bracket"
						classList={{ "content-marks__bracket--end": bracket().side === "end" }}
						aria-hidden="true"
						style={{ left: points(bracket().left), height: height() }}
					/>
				)}
			</Index>
		</>
	);
}
