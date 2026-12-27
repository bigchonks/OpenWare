import type { DrawnObject } from "./objects.ts";
import type { PixelSize } from "./picture-size.ts";
import { naturalSize } from "./ready-picture.ts";
import { storedImage } from "./stored-image.ts";

/** The size that a picture, or the image of a fill, has at the resolution of its image, or undefined for one that Slides does not read. */
export function ownSize({ image: path }: Pick<DrawnObject, "image">): PixelSize | undefined {
	const image = path === null ? undefined : storedImage(path);
	return image && naturalSize(image.bytes, image.type.extension);
}
