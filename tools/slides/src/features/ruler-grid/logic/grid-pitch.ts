/** The least room between two lines of the grid on the screen, in pixels. */
const LINE_ROOM = 5;

/** How far apart the lines of a grid are drawn, in pixels: every line of it, or every second, fourth and so on where they would fill the slide. */
export function gridPitch(spacing: number, scale: number): number {
	const pitch = spacing * scale;
	if (pitch <= 0) return LINE_ROOM;
	return pitch * 2 ** Math.max(0, Math.ceil(Math.log2(LINE_ROOM / pitch)));
}
