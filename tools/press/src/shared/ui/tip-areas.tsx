import { Index } from "solid-js";
import { points } from "../points.ts";
import "./tip-areas.css";

/** A part of a line of text, in points from the left edge of its column, and what the pointer shows on it. */
interface TipArea {
	readonly left: number;
	readonly width: number;
	readonly tip: string;
}

/** What shows more about parts of a line of text while the pointer rests on them. */
export function TipAreas(props: { areas: readonly TipArea[]; height: number }) {
	return (
		<Index each={props.areas}>
			{(area) => (
				<span
					class="tip-areas__area"
					title={area().tip}
					style={{
						left: points(area().left),
						width: points(area().width),
						height: points(props.height),
					}}
				/>
			)}
		</Index>
	);
}
