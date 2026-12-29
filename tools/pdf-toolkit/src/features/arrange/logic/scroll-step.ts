/** How near the top or bottom of the window, in pixels, a dragged page scrolls the pages. */
const EDGE = 90;
/** The most pixels one step scrolls. */
const FASTEST = 14;

/** How far to scroll now for a finger at `y` in a window `height` high: up near the top, down near
 * the bottom, faster the nearer it is, and nowhere in between. */
export function scrollStep(y: number, height: number): number {
	const above = Math.max(0, EDGE - y);
	const below = Math.max(0, y - (height - EDGE));
	const step = ((below - above) / EDGE) * FASTEST;
	return Math.max(-FASTEST, Math.min(FASTEST, step));
}
