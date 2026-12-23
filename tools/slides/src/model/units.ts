/** English Metric Units in a point, the unit Office Open XML writes lengths in. */
const EMU_PER_POINT = 12_700;

/** A length in points in the whole units that files hold. */
export function emuOf(points: number): number {
	return Math.round(points * EMU_PER_POINT);
}

export function pointsOf(emu: number): number {
	return emu / EMU_PER_POINT;
}
