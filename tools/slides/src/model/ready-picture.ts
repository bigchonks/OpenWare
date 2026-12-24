import { t } from "../text.ts";
import { clearPng } from "./clear-png.ts";
import { canDraw, drawPicture, loadPicture } from "./draw-picture.ts";
import { isTurnedPhoto } from "./is-turned-photo.ts";
import type { PictureFile } from "./picture-file.ts";
import { pictureResolution } from "./picture-resolution.ts";
import { type PixelSize, pictureSize } from "./picture-size.ts";
import { sizedSvg } from "./svg-root.ts";
import { withResolution } from "./with-resolution.ts";

/** A picture as the presentation stores it. */
export interface ReadyPicture {
	readonly file: PictureFile;
	/** For an SVG picture, a copy for the programs that do not draw SVG. */
	readonly copy?: Uint8Array;
	/** Its own size, in points. */
	readonly size: PixelSize;
}

/** The kinds of picture that presentations store as PNG, by the extensions of their files. */
const STORED_AS_PNG: ReadonlySet<string> = new Set([".bmp", ".webp"]);

/** The longest side of an object, in points: the most that PowerPoint gives one. */
const LONGEST_SIDE = 12_192;

/** The size in points that a picture has at the resolution its file records, or undefined for a damaged one. */
export function naturalSize(bytes: Uint8Array, extension: string): PixelSize | undefined {
	const pixels = pictureSize(bytes, extension);
	if (pixels === undefined) return undefined;
	const { x, y } = pictureResolution(bytes, extension);
	const [width, height] = [(pixels.width * 72) / x, (pixels.height * 72) / y];
	const scale = Math.min(1, LONGEST_SIDE / width, LONGEST_SIDE / height);
	return { width: width * scale, height: height * scale };
}

/** The copy of an SVG picture as PNG: a clear pixel where nothing draws one, as outside of a browser. */
async function drawnCopy({ file, type }: PictureFile): Promise<Uint8Array> {
	if (!canDraw()) return clearPng();
	const size = pictureSize(file.bytes, type.extension);
	if (size === undefined) throw new Error("The picture gives no size");
	const image = await loadPicture(sizedSvg(file.bytes), type.mediaType);
	return drawPicture(image, size, "image/png");
}

/** A picture's file as presentations store it: a BMP or WebP picture as PNG, a photo upright, and any other as it is. Rejects when the browser cannot read it. */
async function storedFile(picture: PictureFile): Promise<PictureFile> {
	const { file, type } = picture;
	const isConverted = STORED_AS_PNG.has(type.extension);
	if (!canDraw()) {
		if (isConverted) throw new Error("Only a browser reads this kind of picture");
		return picture;
	}
	const image = await loadPicture(file.bytes, type.mediaType);
	const pixels = { width: image.naturalWidth, height: image.naturalHeight };
	if (isConverted) {
		const png = await drawPicture(image, pixels, "image/png");
		const bytes = withResolution(png, pictureResolution(file.bytes, type.extension));
		return { file: { ...file, bytes }, type: { extension: ".png", mediaType: "image/png" } };
	}
	if (type.extension !== ".jpeg" || !isTurnedPhoto(file.bytes)) return picture;
	return { type, file: { ...file, bytes: await drawPicture(image, pixels, "image/jpeg") } };
}

async function madeReady(picture: PictureFile): Promise<ReadyPicture> {
	const isSvg = picture.type.extension === ".svg";
	const file = isSvg ? picture : await storedFile(picture);
	const size = naturalSize(file.file.bytes, file.type.extension);
	if (size === undefined) throw new Error("The picture gives no size");
	return isSvg ? { file, size, copy: await drawnCopy(picture) } : { file, size };
}

/** Reads a chosen picture and makes it what the presentation stores. Rejects with a problem naming the file when it cannot be read. */
export async function readyPicture(picture: PictureFile): Promise<ReadyPicture> {
	try {
		return await madeReady(picture);
	} catch {
		throw new Error(t("problem.picture", { file: picture.file.name }));
	}
}
