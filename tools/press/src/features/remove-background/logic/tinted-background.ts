/** Magenta, as the red, green, blue and opacity of a pixel, through which the picture still shows. */
const TINT = [255, 0, 255, 170];

interface Size {
	readonly width: number;
	readonly height: number;
}

/** A tint over the background of a picture and nothing over the rest, with no more than `most` pixels along a side. */
export function tintedBackground(
	background: Uint8Array,
	{ width, height }: Size,
	most: number,
): Size & { readonly data: Uint8ClampedArray<ArrayBuffer> } {
	const scale = Math.max(1, width / most, height / most);
	const across = Math.max(1, Math.floor(width / scale));
	const down = Math.max(1, Math.floor(height / scale));
	const data = new Uint8ClampedArray(across * down * 4);
	for (let pixel = 0; pixel < across * down; pixel += 1) {
		const column = Math.floor((pixel % across) * scale);
		const row = Math.floor(Math.floor(pixel / across) * scale);
		if (background[row * width + column] === 1) data.set(TINT, pixel * 4);
	}
	return { width: across, height: down, data };
}
