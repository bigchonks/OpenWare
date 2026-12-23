/** English Metric Units in a point, the unit Office Open XML writes lengths in. */
const EMU_PER_POINT = 12_700;

export function pointsOf(emu: number): number {
	return emu / EMU_PER_POINT;
}
