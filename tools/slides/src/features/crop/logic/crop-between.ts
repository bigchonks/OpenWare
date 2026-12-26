interface Box {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The shares of a picture's width and height that a frame leaves out at each side, below 0 where the frame reaches past it. */
export function cropBetween(
	frame: Box,
	picture: Box,
): { left: number; top: number; right: number; bottom: number } {
	const left = (frame.left - picture.left) / picture.width;
	const top = (frame.top - picture.top) / picture.height;
	return {
		left,
		top,
		right: 1 - left - frame.width / picture.width,
		bottom: 1 - top - frame.height / picture.height,
	};
}
