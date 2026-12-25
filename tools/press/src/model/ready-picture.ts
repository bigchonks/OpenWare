import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { clearPng } from "./clear-png.ts";
import { canDraw, drawPicture, loadPicture } from "./draw-picture.ts";
import { isWebp, type PictureInfo, readPicture } from "./picture-file.ts";
import { nameStored } from "./stored-names.ts";

/** A picture as documents store it. */
export interface ReadyPicture extends PictureInfo {
	readonly bytes: Uint8Array;
	/** For an SVG picture, a PNG copy for the programs that do not draw SVG. */
	readonly copy?: Uint8Array;
}

/** A picture stored as its file is. Throws for a file that is none. */
function asItIs(bytes: Uint8Array): ReadyPicture {
	const info = readPicture(bytes);
	if (info === undefined) throw new Error("The file is no picture");
	return { ...info, bytes };
}

/** The whole of a picture drawn anew at its own size. */
async function redrawn(
	image: HTMLImageElement,
	type: "image/png" | "image/jpeg",
): Promise<ReadyPicture> {
	const size = { width: image.naturalWidth, height: image.naturalHeight };
	return asItIs(await drawPicture(image, size, type));
}

/** Whether a photo's pixels are stored on their side, with a note for programs to turn them upright, as phones store them. */
function liesOnItsSide(image: HTMLImageElement, { width, height }: PictureInfo): boolean {
	return width !== height && image.naturalWidth === height && image.naturalHeight === width;
}

/** A picture as a browser reads it: a BMP or WebP picture as PNG, a photo upright, and any other as it is. Rejects for a damaged one. */
async function readInBrowser(bytes: Uint8Array): Promise<ReadyPicture> {
	if (isWebp(bytes)) return redrawn(await loadPicture(bytes, "image/webp"), "image/png");
	const own = asItIs(bytes);
	const image = await loadPicture(bytes, own.type);
	if (own.extension === "svg") return { ...own, copy: await drawPicture(image, own, "image/png") };
	if (own.extension === "bmp") return redrawn(image, "image/png");
	const turns = own.extension === "jpeg" && liesOnItsSide(image, own);
	return turns ? redrawn(image, "image/jpeg") : own;
}

/** A picture as it is read where nothing draws one: the copy of an SVG picture is then one clear pixel. */
function readAlone(bytes: Uint8Array): ReadyPicture {
	const own = asItIs(bytes);
	return own.extension === "svg" ? { ...own, copy: clearPng() } : own;
}

/** Reads a chosen picture and makes it what documents store. Rejects with a problem that names a file which cannot be read. */
export async function readyPicture({ name, bytes }: HeadlessFile): Promise<ReadyPicture> {
	try {
		const picture = canDraw() ? await readInBrowser(bytes) : readAlone(bytes);
		for (const stored of [picture.bytes, picture.copy ?? []].flat()) nameStored(stored, name);
		return picture;
	} catch {
		throw new Error(t("problem.not-picture", { file: name }));
	}
}
