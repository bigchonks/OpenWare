import type { Drawing } from "./drawing.ts";
import type { OfficePackage } from "./package.ts";
import { type PictureInfo, readPicture } from "./picture-file.ts";

const POINTS_IN_INCH = 72;

/** The size in points that a picture has at the resolution its file gives. */
export function naturalSize({
	width,
	height,
	resolution,
}: Pick<PictureInfo, "width" | "height" | "resolution">): { width: number; height: number } {
	const scale = POINTS_IN_INCH / resolution;
	return { width: width * scale, height: height * scale };
}

/** The size in points that a picture's file gives the part of it that shows, or undefined for other objects and files that Press cannot read. */
export function originalSize(
	{ parts }: OfficePackage,
	{ image, vector, removal, uncropped }: Pick<Drawing, "image" | "uncropped"> & Partial<Drawing>,
): { width: number; height: number } | undefined {
	const bytes = parts.get(removal?.original ?? vector ?? image ?? "");
	const picture = bytes instanceof Uint8Array ? readPicture(bytes) : undefined;
	if (picture === undefined) return undefined;
	const { width, height } = naturalSize(picture);
	return { width: width * uncropped.across, height: height * uncropped.down };
}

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
