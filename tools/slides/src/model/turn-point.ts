export interface Point {
	readonly x: number;
	readonly y: number;
}

interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

export function centreOf({ left, top, width, height }: Frame): Point {
	return { x: left + width / 2, y: top + height / 2 };
}

/** A point turned about another, by degrees clockwise. */
export function turnPoint({ x, y }: Point, centre: Point, degrees: number): Point {
	const angle = (degrees * Math.PI) / 180;
	const [across, down] = [x - centre.x, y - centre.y];
	return {
		x: centre.x + across * Math.cos(angle) - down * Math.sin(angle),
		y: centre.y + across * Math.sin(angle) + down * Math.cos(angle),
	};
}

/** An angle in degrees as the same one from 0 up to 360. */
export function withinTurn(degrees: number): number {
	return ((degrees % 360) + 360) % 360;
}

/** An angle of one degree in the units that files hold. */
export const UNITS_PER_DEGREE = 60_000;

/** An angle in degrees in the whole units that files hold. */
export function angleUnits(degrees: number): number {
	return Math.round(withinTurn(degrees) * UNITS_PER_DEGREE) % (360 * UNITS_PER_DEGREE);
}
