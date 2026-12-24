/** How many per cent apart the zooms are that Zoom In and Zoom Out go through. */
const STEP = 10;

/** The next multiple of 10 per cent above a zoom, or below it for the direction -1. */
export function steppedZoom(percent: number, direction: 1 | -1): number {
	const steps = percent / STEP;
	return (direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * STEP;
}
