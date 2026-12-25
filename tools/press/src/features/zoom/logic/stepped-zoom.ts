const STEP = 10;

/** The next multiple of 10 per cent above a zoom, or below it. */
export function steppedZoom(percent: number, direction: "in" | "out"): number {
	if (direction === "in") return Math.floor(percent / STEP) * STEP + STEP;
	return Math.ceil(percent / STEP) * STEP - STEP;
}
