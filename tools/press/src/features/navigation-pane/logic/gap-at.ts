/** The gap between rows, one below another, that a height is nearest to: 0 above the first one, up to their count below the last. */
export function gapAt(
	rows: readonly { readonly top: number; readonly bottom: number }[],
	y: number,
): number {
	const below = rows.findIndex(({ top, bottom }) => y < (top + bottom) / 2);
	return below < 0 ? rows.length : below;
}
