import { listen } from "../../../model/listen.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { currentZoom, LEAST_ZOOM, MOST_ZOOM } from "../../../model/zoom.ts";

/** Two fingers on the view: how far apart they were put down, in pixels, and the zoom then. */
interface Pinch {
	readonly distance: number;
	readonly percent: number;
}

/** How far apart two fingers are, in pixels, or undefined unless there are just two. */
function fingerDistance({ touches }: TouchEvent): number | undefined {
	const [first, second] = [touches[0], touches[1]];
	if (first === undefined || second === undefined || touches.length > 2) return undefined;
	return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
}

/** Zooms the view in `region` as two fingers on it move apart or together, in place of the browser's own zoom. */
export function PinchZoom(props: { session: Session; region: HTMLElement | undefined }) {
	let pinch: Pinch | null = null;
	const start = (event: TouchEvent) => {
		const distance = fingerDistance(event);
		pinch = distance ? { distance, percent: currentZoom().percent } : null;
		if (pinch !== null) event.preventDefault();
	};
	const move = (event: TouchEvent) => {
		const distance = fingerDistance(event);
		if (pinch === null || distance === undefined) return;
		event.preventDefault();
		const asked = Math.round((pinch.percent * distance) / pinch.distance);
		const percent = Math.min(MOST_ZOOM, Math.max(LEAST_ZOOM, asked));
		if (percent !== currentZoom().percent) runCommand(props.session, "view.zoom", { percent });
	};
	const end = () => {
		pinch = null;
	};
	listen(() => props.region, "touchstart", start);
	listen(() => props.region, "touchmove", move);
	listen(() => props.region, "touchend", end);
	listen(() => props.region, "touchcancel", end);
	return null;
}
