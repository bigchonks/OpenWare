import type { PixelSize } from "./picture-size.ts";

/** The longest side of a picture drawn anew, in pixels, so that a small file cannot fill the memory. */
const LONGEST_SIDE = 8192;

/** How much of a photo's detail is kept as it is drawn anew. */
const QUALITY = 0.95;

/** Whether pictures can be drawn here, as they can in browsers. */
export function canDraw(): boolean {
	return typeof OffscreenCanvas !== "undefined";
}

/** The picture that a file holds, ready to be drawn. Rejects when the browser cannot read it. */
export async function loadPicture(bytes: Uint8Array, mediaType: string): Promise<HTMLImageElement> {
	const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mediaType }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		return image;
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** A canvas with a picture drawn on it, `size` in pixels unless that is too large. */
export function drawnContext(
	image: HTMLImageElement,
	size: PixelSize,
): { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D } {
	const scale = Math.min(1, LONGEST_SIDE / size.width, LONGEST_SIDE / size.height);
	const width = Math.max(1, Math.round(size.width * scale));
	const height = Math.max(1, Math.round(size.height * scale));
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext("2d");
	if (context === null) throw new Error("The browser has no canvas to draw on");
	context.drawImage(image, 0, 0, width, height);
	return { canvas, context };
}

/** The file of what is drawn on a canvas. */
export async function storedDrawing(
	canvas: OffscreenCanvas,
	mediaType: "image/png" | "image/jpeg",
): Promise<Uint8Array> {
	const drawn = await canvas.convertToBlob({ type: mediaType, quality: QUALITY });
	return new Uint8Array(await drawn.arrayBuffer());
}

/** The file of a picture drawn anew, `size` in pixels unless that is too large. */
export function drawPicture(
	image: HTMLImageElement,
	size: PixelSize,
	mediaType: "image/png" | "image/jpeg",
): Promise<Uint8Array> {
	return storedDrawing(drawnContext(image, size).canvas, mediaType);
}
