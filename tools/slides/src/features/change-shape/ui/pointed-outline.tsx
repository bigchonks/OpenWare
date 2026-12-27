import { For, Index } from "solid-js";
import { POINT_HANDLES } from "../../../model/change-points.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { mapPath, type PathPoint, pathData } from "../../../model/outline-path.ts";
import { everyPoint, outlineThrough, type PointPart } from "../../../model/outline-points.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { ontoSlide } from "../../../model/shape-space.ts";
import "./pointed-outline.css";

/** Draws the outline of a shape through its points, `scale` pixels per point, with a square at each and the handles of the one that is `chosen`. */
export function PointedOutline(props: {
	object: DrawnObject;
	points: readonly PointPart[];
	chosen: number | null;
	scale: number;
}) {
	const place = () => placeOnSlide(props.object);
	const inLayer = (point: PathPoint): PathPoint => {
		const { x, y } = ontoSlide(point, props.object, place());
		return [x * props.scale, y * props.scale];
	};
	const path = () =>
		outlineThrough(props.points)
			.map((part) => pathData(mapPath(part.path, inLayer)))
			.join("");
	const squares = () => everyPoint(props.points).map(({ at }) => inLayer(at));
	/** The handles of the chosen point, and where it is itself. */
	const handles = () => {
		const point = props.chosen === null ? undefined : everyPoint(props.points)[props.chosen];
		return POINT_HANDLES.flatMap((name) => {
			const handle = point?.[name];
			return point === undefined || handle === undefined
				? []
				: [{ name, from: inLayer(point.at), at: inLayer(handle) }];
		});
	};
	const placed = ([x, y]: PathPoint) => ({ left: `${x}px`, top: `${y}px` });
	return (
		<>
			<svg class="pointed-outline" aria-hidden="true">
				<path class="pointed-outline__line" d={path()} />
				<path class="pointed-outline__reach" data-outline="" d={path()} />
				<For each={handles()}>
					{({ from, at }) => (
						<line class="pointed-outline__line" x1={from[0]} y1={from[1]} x2={at[0]} y2={at[1]} />
					)}
				</For>
			</svg>
			<Index each={squares()}>
				{(at, index) => (
					<span
						class="pointed-outline__point"
						classList={{ "pointed-outline__point--chosen": index === props.chosen }}
						data-outline=""
						data-outline-point={index}
						style={placed(at())}
					/>
				)}
			</Index>
			<For each={handles()}>
				{({ name, at }) => (
					<span
						class="pointed-outline__handle"
						data-outline=""
						data-outline-point={props.chosen}
						data-outline-handle={name}
						style={placed(at)}
					/>
				)}
			</For>
		</>
	);
}
