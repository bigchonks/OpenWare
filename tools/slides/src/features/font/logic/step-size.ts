const LARGEST = 4000;

/** The size one step along the ascending `sizes` from `size`. Above them a step is 10 points, and below them 1 point down. */
export function stepSize(sizes: readonly number[], size: number, direction: "up" | "down"): number {
	const last = sizes.at(-1) ?? 0;
	if (direction === "up") {
		return sizes.find((each) => each > size) ?? Math.min(LARGEST, size + 10);
	}
	if (size > last) return Math.max(last, size - 10);
	return sizes.findLast((each) => each < size) ?? Math.max(1, size - 1);
}
