interface Size {
	readonly width: number;
	readonly height: number;
}

/** The largest size in the proportions of `size` that fits a frame, no more than `mostScale` times its own. */
export function fittedSize(
	{ width, height }: Size,
	frame: Size,
	mostScale = Number.POSITIVE_INFINITY,
): Size {
	const scale = Math.min(mostScale, frame.width / width, frame.height / height);
	return { width: width * scale, height: height * scale };
}
