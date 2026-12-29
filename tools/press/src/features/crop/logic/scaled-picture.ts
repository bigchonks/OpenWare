interface Size {
	readonly width: number;
	readonly height: number;
}

/** Where a picture stands in the middle of a frame once it is scaled, in its own proportions, until it covers the frame or fits in it. */
export function scaledPicture({ width, height }: Size, frame: Size, until: "covers" | "fits") {
	const scales = [frame.width / width, frame.height / height];
	const scale = until === "covers" ? Math.max(...scales) : Math.min(...scales);
	const size = { width: width * scale, height: height * scale };
	return {
		left: (frame.width - size.width) / 2,
		top: (frame.height - size.height) / 2,
		...size,
	};
}
