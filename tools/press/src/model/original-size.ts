import type { Drawing } from "./drawing.ts";
import type { OfficePackage } from "./package.ts";
import { readPicture } from "./picture-file.ts";

const POINTS_IN_INCH = 72;

/** The size in points that a picture's file gives the part of it that shows, or undefined for other objects and files that Press cannot read. */
export function originalSize(
	{ parts }: OfficePackage,
	{ image, uncropped }: Pick<Drawing, "image" | "uncropped">,
): { width: number; height: number } | undefined {
	const bytes = image === null ? undefined : parts.get(image);
	const picture = bytes instanceof Uint8Array ? readPicture(bytes) : undefined;
	if (picture === undefined) return undefined;
	const scale = POINTS_IN_INCH / picture.resolution;
	return {
		width: picture.width * scale * uncropped.across,
		height: picture.height * scale * uncropped.down,
	};
}
