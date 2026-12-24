/** The cursors of handles that resize, each an eighth of a turn clockwise from the one before, from straight up. */
const CURSORS = ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"] as const;

/** The cursor of a sizing handle, by which way it lies from its object's centre, across and down, once the object is turned by `rotation` degrees. */
export function handleCursor(
	[across, down]: readonly [number, number],
	rotation: number,
): (typeof CURSORS)[number] {
	const angle = (Math.atan2(Math.sign(across), -Math.sign(down)) * 180) / Math.PI + rotation;
	const eighth = Math.round(angle / 45) % CURSORS.length;
	return CURSORS[(eighth + CURSORS.length) % CURSORS.length] ?? "ns-resize";
}
