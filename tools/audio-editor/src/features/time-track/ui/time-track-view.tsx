import { followDrag, grabReach } from "../../../model/pointer-drag.ts";
import { project, type Track } from "../../../model/project.ts";
import { dragPoint, rangeOf, speedAt } from "../state.ts";
import "./time-track-view.css";

/** The columns the speed line is drawn with, and how near in pixels a press must come to a point to move it. */
const [COLUMNS, GRAB] = [200, 6];
const span = () => project.view.end - project.view.start || 1;

/** Where `speed` lies on `track`'s scale, from 0 at the top to 100 at the bottom. */
function heightOf(track: Track, speed: number): number {
	const { lower, upper, logScale } = rangeOf(track);
	const [low = 0, high = 1, at = 0] = [lower, upper, speed].map(logScale ? Math.log : Number);
	return 100 - (100 * (at - low)) / (high - low);
}

/** The time under the pointer, and the speed its height gives on `track`'s scale. */
function pointerAt(track: Track, event: PointerEvent, area: DOMRect) {
	const { lower, upper, logScale } = rangeOf(track);
	const share = 1 - (event.clientY - area.top) / area.height;
	return {
		time: project.view.start + ((event.clientX - area.left) / area.width) * span(),
		speed: logScale ? lower * (upper / lower) ** share : lower + (upper - lower) * share,
	};
}

/** Places a point where the drag `event` starts is released: the point it started on moved, else a new one. */
function press(track: Track, event: PointerEvent & { currentTarget: SVGSVGElement }): void {
	const area = event.currentTarget.getBoundingClientRect();
	const { time } = pointerAt(track, event, area);
	const reach = (grabReach(event, GRAB) / area.width) * span();
	const point = (track.points ?? []).findIndex((at) => Math.abs(at.time - time) <= reach);
	const place = (up: PointerEvent) =>
		dragPoint(track, { ...pointerAt(track, up, area), ...(point < 0 ? {} : { point }) });
	if (event.button === 0) followDrag(event, { drop: place });
}

/** A time track's speed line against its scale, the lower limit at the bottom and the upper at the top; dragging it adds or moves a point. */
export function TimeTrackView(props: { track: Track }) {
	const line = () =>
		Array.from({ length: COLUMNS + 1 }, (_, column) => {
			const time = project.view.start + (column / COLUMNS) * span();
			return `${column},${heightOf(props.track, speedAt(props.track, time))}`;
		}).join(" ");
	return (
		<svg
			class="time-track"
			viewBox={`0 0 ${COLUMNS} 100`}
			preserveAspectRatio="none"
			aria-hidden="true"
			onPointerDown={(event) => press(props.track, event)}
		>
			<polyline
				points={line()}
				fill="none"
				stroke="var(--openware-accent)"
				stroke-width="2"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
	);
}
