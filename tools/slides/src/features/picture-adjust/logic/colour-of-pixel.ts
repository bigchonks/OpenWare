/** An image's pixels, row by row, each as red, green, blue and opacity from 0 to 255. */
interface Pixels {
	readonly width: number;
	readonly height: number;
	readonly pixels: ArrayLike<number>;
}

/** The colour, #RRGGBB, of the pixel at shares from 0 to 1 across and down an image. */
export function colourOfPixel(
	{ width, height, pixels }: Pixels,
	share: { readonly x: number; readonly y: number },
): string {
	const column = Math.min(width - 1, Math.floor(share.x * width));
	const row = Math.min(height - 1, Math.floor(share.y * height));
	const start = (row * width + column) * 4;
	const pairs = [0, 1, 2].map((channel) =>
		(pixels[start + channel] ?? 0).toString(16).padStart(2, "0"),
	);
	return `#${pairs.join("").toUpperCase()}`;
}
