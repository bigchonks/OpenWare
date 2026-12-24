import { listen } from "../../../model/listen.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { currentZoom, LEAST_ZOOM, MOST_ZOOM } from "../../../model/zoom.ts";
import { steppedZoom } from "../logic/stepped-zoom.ts";

/** How far the wheel turns for one step, in pixels. A touchpad's pinch turns it by a few at a time. */
const PIXELS_PER_STEP = 50;

/** How many pixels a wheel that counts in lines or pages turns for each of them. */
const UNIT_PIXELS: Readonly<Record<number, number>> = {
	[WheelEvent.DOM_DELTA_PIXEL]: 1,
	[WheelEvent.DOM_DELTA_LINE]: 33,
	[WheelEvent.DOM_DELTA_PAGE]: 800,
};

/** Zooms the view in `region` with Ctrl, or Command, and the mouse wheel, in place of the browser's own zoom. */
export function WheelZoom(props: { session: Session; region: HTMLElement | undefined }) {
	let turned = 0;
	const turn = (event: WheelEvent) => {
		if (!event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		turned += event.deltaY * (UNIT_PIXELS[event.deltaMode] ?? 1);
		if (Math.abs(turned) < PIXELS_PER_STEP) return;
		const stepped = steppedZoom(currentZoom().percent, turned < 0 ? 1 : -1);
		turned = 0;
		const percent = Math.min(MOST_ZOOM, Math.max(LEAST_ZOOM, stepped));
		runCommand(props.session, "view.zoom", { percent });
	};
	listen(() => props.region, "wheel", turn);
	return null;
}
