const FULL_TURN = 360;

/** An angle in degrees as the one from 0 up to 360 that turns an object as far. */
export function turnAngle(degrees: number): number {
	return ((degrees % FULL_TURN) + FULL_TURN) % FULL_TURN;
}
