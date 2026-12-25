export interface Point {
	readonly x: number;
	readonly y: number;
}

/** The frame of an object on its page, in points. */
export interface TurnedFrame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** In degrees clockwise about its middle. */
	readonly rotation: number;
}

/** A point turned about 0, 0 by degrees clockwise. */
export function turnedPoint({ x, y }: Point, degrees: number): Point {
	const angle = (degrees * Math.PI) / 180;
	const [cosine, sine] = [Math.cos(angle), Math.sin(angle)];
	return { x: x * cosine - y * sine, y: x * sine + y * cosine };
}
