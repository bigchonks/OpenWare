interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** How much of a picture is cut off at each side, as shares of its width and height. */
interface Shares {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** Where all of a picture would lie, of which `frame` shows what a crop leaves. */
export function wholePicture({ left, top, width, height }: Frame, crop: Shares): Frame {
	const wide = width / (1 - crop.left - crop.right);
	const high = height / (1 - crop.top - crop.bottom);
	return { left: left - crop.left * wide, top: top - crop.top * high, width: wide, height: high };
}
