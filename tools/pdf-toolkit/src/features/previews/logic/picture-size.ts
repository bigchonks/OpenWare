/** The width and height, in pixels, of a picture of a `width` × `height` page turned by
 * `rotation` degrees, fitted into a square of `size` pixels. */
export function pictureSize(
	width: number,
	height: number,
	rotation: number,
	size: number,
): { width: number; height: number } {
	const turned = rotation % 180 !== 0;
	const wide = turned ? height : width;
	const tall = turned ? width : height;
	const scale = size / Math.max(wide, tall);
	return { width: Math.round(wide * scale), height: Math.round(tall * scale) };
}
