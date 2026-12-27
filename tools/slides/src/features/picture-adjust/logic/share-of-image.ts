/** A picture on a slide: its frame before it is turned about its centre, and the shares of its image that are cut off at each side. */
interface PlacedPicture {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** In degrees clockwise. */
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	readonly crop: {
		readonly left: number;
		readonly top: number;
		readonly right: number;
		readonly bottom: number;
	};
}

interface Point {
	readonly x: number;
	readonly y: number;
}

function isShare(value: number): boolean {
	return value >= 0 && value <= 1;
}

/** Where a share of a side falls on a side of which `start` and `end` are cut off. */
function uncut(share: number, start: number, end: number): number {
	return start + share * (1 - start - end);
}

/** Where a point of the slide falls on a picture's image, as shares across and down all of it, or null for one outside of what the picture shows. */
export function shareOfImage(picture: PlacedPicture, point: Point): Point | null {
	const { width, height, crop } = picture;
	const angle = (-picture.rotation * Math.PI) / 180;
	const x = point.x - picture.left - width / 2;
	const y = point.y - picture.top - height / 2;
	const across = (x * Math.cos(angle) - y * Math.sin(angle)) / width + 0.5;
	const down = (x * Math.sin(angle) + y * Math.cos(angle)) / height + 0.5;
	if (!isShare(across) || !isShare(down)) return null;
	const share = {
		x: uncut(picture.flipH ? 1 - across : across, crop.left, crop.right),
		y: uncut(picture.flipV ? 1 - down : down, crop.top, crop.bottom),
	};
	return isShare(share.x) && isShare(share.y) ? share : null;
}
