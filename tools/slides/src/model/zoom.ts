import { createSignal } from "solid-js";
import { presentation } from "./document.ts";
import { view, viewZoom } from "./view.ts";

interface Size {
	readonly width: number;
	readonly height: number;
}

/** The zooms that a view takes, in per cent. */
export const LEAST_ZOOM = 10;
export const MOST_ZOOM = 400;

/** At 100 % a slide is as large as on paper: 96 pixels to the inch of 72 points. */
const PIXELS_PER_POINT = 96 / 72;

/** How wide a slide's picture in the Slide Sorter is at 100 %, in pixels. */
const SORTER_PICTURE = 240;

/**
 * The room that the window leaves for the page, in pixels, which the part showing it measures.
 * Until one does, as in a session without its interface, it is that of a window of common size.
 */
const [room, setRoom] = createSignal<Size>({ width: 960, height: 540 });

export { setRoom };

/** The page that the view shows, in points: the slide, or its notes page. */
function shownPage(): Size {
	const open = presentation();
	const size = view() === "notes-page" ? open?.notesSize : open?.size;
	return size ?? { width: 0, height: 0 };
}

/** The pixels per point at 100 %. */
function fullScale(): number {
	const { width } = shownPage();
	return view() === "slide-sorter" && width > 0 ? SORTER_PICTURE / width : PIXELS_PER_POINT;
}

/** The pixels per point at which the page is as large as fits its room, or 0 while there is no page or no room. */
function fittedScale(): number {
	const [page, space] = [shownPage(), room()];
	if (page.width <= 0 || page.height <= 0) return 0;
	return Math.max(0, Math.min(space.width / page.width, space.height / page.height));
}

/** The pixels per point at which the view that shows now draws its page. */
export function pageScale(): number {
	const zoom = viewZoom();
	return zoom === "fit" ? fittedScale() : (fullScale() * zoom) / 100;
}

/** The zoom at which the page fits its room, in whole per cent. */
export function fittedPercent(): number {
	const percent = Math.round((fittedScale() / fullScale()) * 100);
	return Math.min(MOST_ZOOM, Math.max(LEAST_ZOOM, percent));
}

/** The zoom of the view that shows now, and whether it follows the window's size. */
export function currentZoom(): { percent: number; fit: boolean } {
	const zoom = viewZoom();
	return zoom === "fit" ? { percent: fittedPercent(), fit: true } : { percent: zoom, fit: false };
}
