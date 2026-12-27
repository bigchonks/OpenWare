import { drawnPath } from "../../../model/drawn-path.ts";
import { type PathPoint, pathData } from "../../../model/outline-path.ts";
import type { PathKind } from "../../../model/shape-gallery.ts";
import { closesAt } from "../logic/closes-at.ts";
import "./path-so-far.css";

/** Draws the path through points of the slide as it is so far, on to `pointer`, where the pointer is. */
export function PathSoFar(props: {
	kind: PathKind;
	points: readonly PathPoint[];
	pointer: PathPoint;
	/** Pixels per point. */
	scale: number;
}) {
	const isClicked = () => props.kind !== "scribble";
	const isClosing = () => isClicked() && closesAt(props.points, props.pointer, props.scale);
	const placed = () => {
		const goesOn = isClicked() && !isClosing();
		const points = goesOn ? [...props.points, props.pointer] : props.points;
		return points.map(([x, y]): PathPoint => [x * props.scale, y * props.scale]);
	};
	return (
		<svg class="lines-layer__drawn" aria-hidden="true">
			<path d={pathData(drawnPath(props.kind, placed(), isClosing()))} />
			<circle class="path-so-far__start" cx={placed()[0]?.[0]} cy={placed()[0]?.[1]} r="4" />
		</svg>
	);
}
