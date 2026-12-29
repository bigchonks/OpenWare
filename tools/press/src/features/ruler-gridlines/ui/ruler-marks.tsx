import { createMemo, Index, Show } from "solid-js";
import { lengthUnit } from "../../../model/length-unit.ts";
import { points } from "../../../shared/points.ts";
import type { RulerStretch } from "../../../shared/ui/ruler-marker.tsx";
import "./ruler-marks.css";

/** The points between two marks: a number and the line half way to the next. */
function halfApart(): number {
	const { apart, points: size } = lengthUnit();
	return (apart * size) / 2;
}

/** The marks that fit between two places, every half of what lies between two numbers from the margin on, by their number from it. */
function marksBetween(start: number, end: number): number[] {
	const apart = halfApart();
	const first = Math.ceil(start / apart);
	const count = Math.floor(end / apart) - first + 1;
	return Array.from({ length: Math.max(0, count) }, (_, index) => first + index);
}

/** A mark of the scale: a number, or a line half way to the next. */
function Mark(props: { half: number; isUpright: boolean }) {
	const isWhole = () => props.half % 2 === 0;
	const place = () => points(props.half * halfApart());
	return (
		<span
			class="ruler-marks__mark"
			classList={{
				"ruler-marks__mark--half": !isWhole(),
				"ruler-marks__mark--upright": props.isUpright,
			}}
			style={{ [props.isUpright ? "top" : "left"]: place() }}
		>
			<Show when={isWhole() && props.half !== 0}>
				{(Math.abs(props.half) / 2) * lengthUnit().apart}
			</Show>
		</span>
	);
}

/** The scale of a ruler over the whole page, measured from where its column of text starts. */
export function RulerMarks(props: { column: RulerStretch; isUpright?: boolean }) {
	const marks = createMemo(() => {
		const { left, pageWidth } = props.column;
		return marksBetween(-left, pageWidth - left);
	});
	return (
		<div aria-hidden="true">
			<Index each={marks()}>
				{(half) => <Mark half={half()} isUpright={props.isUpright === true} />}
			</Index>
		</div>
	);
}
