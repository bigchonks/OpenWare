/** English Metric Units in a point, the unit Office Open XML writes lengths in. */
const EMU_PER_POINT = 12_700;

export function pointsOf(emu: number): number {
	return emu / EMU_PER_POINT;
}

/** A length in points in the whole units that drawings are measured in. */
export function emuOf(points: number): number {
	return Math.round(points * EMU_PER_POINT);
}

/** Points from twentieths of a point, the unit WordprocessingML writes lengths in. */
export function pointsFromTwips(twips: number): number {
	return twips / 20;
}

/** Twentieths of a point from points. */
export function twipsOf(points: number): number {
	return Math.round(points * 20);
}

export const POINTS_PER_CENTIMETRE = 72 / 2.54;
