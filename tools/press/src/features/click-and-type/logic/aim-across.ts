/** How text is aligned that starts where the pointer is. */
export type Aim = "left" | "centre" | "right";

/** How near to the middle or the right edge of its column text is centred or aligned right, in points. */
const NEAR = 36;

/** How text that starts at a distance from the left edge of a column `width` wide is aligned. */
export function aimAcross(x: number, width: number): Aim {
	if (Math.abs(x - width / 2) <= NEAR) return "centre";
	return width - x <= NEAR ? "right" : "left";
}
