import { decodePDFRawStream, PDFContext, PDFName, PDFRawStream, PngEmbedder } from "pdf-lib";
import { hexOf } from "./colour-maths.ts";
import { canDraw, canvasOf, loadPicture } from "./draw-picture.ts";
import { type PictureInfo, readPicture } from "./picture-file.ts";
import type { Pixels } from "./pixels.ts";

/** The most pixels of a picture that is read without a browser, so that a small file cannot fill the memory. */
const MOST_PIXELS = 64_000_000;

/** Reads the pixels of a PNG picture where no browser draws it. */
async function decodePng(bytes: Uint8Array, { width, height }: PictureInfo): Promise<Pixels> {
	if (width * height > MOST_PIXELS) throw new Error("The picture is too large");
	const context = PDFContext.create();
	const embedder = await PngEmbedder.for(bytes);
	const image = context.lookup(await embedder.embedIntoContext(context));
	if (!(image instanceof PDFRawStream)) throw new Error("The picture has no pixels");
	const mask = image.dict.lookup(PDFName.of("SMask"));
	const colours = decodePDFRawStream(image).decode();
	const opacities = mask instanceof PDFRawStream ? decodePDFRawStream(mask).decode() : undefined;
	const data = new Uint8ClampedArray(width * height * 4);
	for (let pixel = 0; pixel < width * height; pixel += 1) {
		data.set(colours.subarray(pixel * 3, pixel * 3 + 3), pixel * 4);
		data[pixel * 4 + 3] = opacities?.[pixel] ?? 255;
	}
	return { width, height, data };
}

/** The size of a picture that has at most `most` pixels along a side. */
function sizeWithin({ width, height }: PictureInfo, scale: number, most: number) {
	const least = Math.min(scale, most / width, most / height);
	const side = (length: number) => Math.max(1, Math.round(length * least));
	return { width: side(width), height: side(height) };
}

/** Reads the pixels of a picture's file, drawn at `scale` times its size but no larger than `most` pixels along a side. Undefined where nothing here reads it. */
export async function readPixels(
	bytes: Uint8Array,
	{ scale = 1, most }: { readonly scale?: number; readonly most: number },
): Promise<Pixels | undefined> {
	const info = readPicture(bytes);
	if (info === undefined) return undefined;
	try {
		if (!canDraw()) return info.extension === "png" ? await decodePng(bytes, info) : undefined;
		const { width, height } = sizeWithin(info, scale, most);
		const { context } = canvasOf(width, height);
		context.drawImage(await loadPicture(bytes, info.type), 0, 0, width, height);
		return { width, height, data: context.getImageData(0, 0, width, height).data };
	} catch {
		return undefined;
	}
}

/** The place of a point in a picture, as shares of its width and height from its top-left corner. */
interface PicturePoint {
	readonly across: number;
	readonly down: number;
}

/** Draws nothing but the pixel at a point of a picture. */
async function drawnPixel(bytes: Uint8Array, info: PictureInfo, point: PicturePoint) {
	const image = await loadPicture(bytes, info.type);
	const [left, top] = [
		Math.min(info.width - 1, Math.floor(point.across * info.width)),
		Math.min(info.height - 1, Math.floor(point.down * info.height)),
	];
	const { context } = canvasOf(1, 1);
	context.drawImage(image, -left, -top, info.width, info.height);
	return context.getImageData(0, 0, 1, 1).data;
}

/** The pixel at a point of a PNG picture, read without a browser. */
async function decodedPixel(bytes: Uint8Array, info: PictureInfo, point: PicturePoint) {
	const { width, height, data } = await decodePng(bytes, info);
	const column = Math.min(width - 1, Math.floor(point.across * width));
	const row = Math.min(height - 1, Math.floor(point.down * height));
	const start = (row * width + column) * 4;
	return data.subarray(start, start + 4);
}

/** The colour of a picture's file at a point as #RRGGBB, or undefined where nothing here reads it. */
export async function colourAt(
	bytes: Uint8Array,
	point: PicturePoint,
): Promise<string | undefined> {
	const info = readPicture(bytes);
	if (info === undefined || (!canDraw() && info.extension !== "png")) return undefined;
	try {
		const read = canDraw() ? drawnPixel : decodedPixel;
		const [red = 0, green = 0, blue = 0] = await read(bytes, info, point);
		return hexOf([red / 255, green / 255, blue / 255]);
	} catch {
		return undefined;
	}
}
