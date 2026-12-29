/** The side of a row, among `count` of them, that a gap between them which something is dragged to is at. */
export function dropSide(
	index: number,
	count: number,
	gap: number | undefined,
): "before" | "after" | undefined {
	if (gap === index) return "before";
	return index === count - 1 && gap === count ? "after" : undefined;
}
