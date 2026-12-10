/** The rotation, in degrees from 0 to 270, after turning `rotation` by `delta` degrees. */
export function turn(rotation: number, delta: number): number {
	return (((rotation + delta) % 360) + 360) % 360;
}
