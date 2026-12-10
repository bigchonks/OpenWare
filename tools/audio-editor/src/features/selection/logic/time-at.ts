/** The time under the horizontal position `x` of an area that shows `view` across its width. */
export function timeAt(
	x: number,
	area: { left: number; width: number },
	view: { start: number; end: number },
): number {
	return view.start + ((x - area.left) / (area.width || 1)) * (view.end - view.start);
}
