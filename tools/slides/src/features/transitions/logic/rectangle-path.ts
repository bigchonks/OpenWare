import { polygonPath } from "../../../shared/polygon-path.ts";

interface Rectangle {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The path of a rectangle. */
export function rectanglePath({ left, top, width, height }: Rectangle): string {
	const [right, bottom] = [left + width, top + height];
	return polygonPath([
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom],
	]);
}
