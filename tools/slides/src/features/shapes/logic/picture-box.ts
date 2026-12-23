type Place = readonly [x: number, y: number];

/** The viewBox of a picture that shows a frame of a size, and the points drawn outside of it, with `room` around. */
export function pictureBox(
	drawn: readonly Place[],
	size: { width: number; height: number },
	room: number,
): string {
	const frame: Place[] = [
		[0, 0],
		[size.width, size.height],
	];
	const points = [...frame, ...drawn];
	const across = points.map(([x]) => x);
	const down = points.map(([, y]) => y);
	const [left, top] = [Math.min(...across), Math.min(...down)];
	const [width, height] = [Math.max(...across) - left, Math.max(...down) - top];
	return [left - room, top - room, width + 2 * room, height + 2 * room].join(" ");
}
