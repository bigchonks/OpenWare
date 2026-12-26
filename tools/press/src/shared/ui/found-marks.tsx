import { createMemo, Index } from "solid-js";
import type { PlacedLine } from "../../model/layout.ts";
import { areaInLine } from "../../model/lines.ts";
import type { MarkedStretches } from "../../model/marked-stretches.ts";
import { points } from "../points.ts";
import "./found-marks.css";

/** Highlights what a search finds in a line. */
export function FoundMarks(props: {
	placed: PlacedLine;
	marked: MarkedStretches;
	/** Whether it stays marked for reading, which shows in another colour. */
	isKept?: boolean;
}) {
	const areas = createMemo(() => {
		const { block, line } = props.placed.box;
		const stretches = props.marked.get(block.element) ?? [];
		return stretches.flatMap((stretch) => areaInLine(line, stretch) ?? []);
	});
	return (
		<Index each={areas()}>
			{(area) => (
				<span
					class="found-marks__match"
					classList={{ "found-marks__match--kept": props.isKept }}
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
