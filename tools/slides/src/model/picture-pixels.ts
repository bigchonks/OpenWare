import { adjustPixels, type ImagePixels } from "./adjust-pixels.ts";
import { canDraw, drawnContext, loadPicture, storedDrawing } from "./draw-picture.ts";
import type { ImageStep } from "./image-steps.ts";
import { type PixelSize, pictureSize } from "./picture-size.ts";
import { type PictureType, pictureType } from "./picture-type.ts";
import { pngFile } from "./png-file.ts";
import { readPng } from "./read-png.ts";
import { sizedSvg } from "./svg-root.ts";

/** The longest side in pixels that an SVG picture is drawn at. */
const DRAWN_SIDE = 2400;

/** A picture ready to be drawn, with the size in pixels to draw it at: its own, or for an SVG picture one that shows it sharp. Rejects when the browser cannot read it. */
export async function drawablePicture(
	bytes: Uint8Array,
	{ extension, mediaType }: PictureType,
): Promise<{ image: HTMLImageElement; size: PixelSize }> {
	const isSvg = extension === ".svg";
	const image = await loadPicture(isSvg ? sizedSvg(bytes) : bytes, mediaType);
	const usual = { width: image.naturalWidth, height: image.naturalHeight };
	const { width, height } = pictureSize(bytes, extension) ?? usual;
	const scale = isSvg ? DRAWN_SIDE / Math.max(width, height) : 1;
	return { image, size: { width: width * scale, height: height * scale } };
}

async function drawnPixels(bytes: Uint8Array): Promise<ImagePixels | undefined> {
	const type = pictureType(bytes);
	if (type === undefined) return undefined;
	const { image, size } = await drawablePicture(bytes, type);
	const { canvas, context } = drawnContext(image, size);
	const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
	return { width: canvas.width, height: canvas.height, pixels: data };
}

/** The pixels of a picture's file. Outside of a browser only PNG pictures are read. Undefined for one that cannot be. */
export async function picturePixels(bytes: Uint8Array): Promise<ImagePixels | undefined> {
	try {
		if (canDraw()) return await drawnPixels(bytes);
		return pictureType(bytes)?.extension === ".png" ? readPng(bytes) : undefined;
	} catch {
		return undefined;
	}
}

async function pngOf(image: ImagePixels): Promise<Uint8Array> {
	const { width, height, pixels } = image;
	if (!canDraw()) {
		const bytes = new Uint8Array(pixels.buffer);
		return pngFile({ width, height, colours: "red-green-blue-alpha", pixels: bytes });
	}
	const canvas = new OffscreenCanvas(width, height);
	canvas.getContext("2d")?.putImageData(new ImageData(pixels, width, height), 0, 0);
	return storedDrawing(canvas, "image/png");
}

/** A picture's file as PNG with its pixels changed, or undefined for one that cannot be read. */
export async function adjustedPicture(
	bytes: Uint8Array,
	steps: readonly ImageStep[],
): Promise<Uint8Array | undefined> {
	const image = await picturePixels(bytes);
	if (image === undefined) return undefined;
	adjustPixels(image, steps);
	return pngOf(image);
}
