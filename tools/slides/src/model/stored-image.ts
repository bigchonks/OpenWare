import type { SlidesImage } from "@openware/tool-sdk/headless";
import { documentPackage } from "./document.ts";
import { pictureSize } from "./picture-size.ts";
import { type PictureType, pictureType } from "./picture-type.ts";

/** An image of the presentation, as its part holds it. */
interface StoredImage {
	readonly bytes: Uint8Array;
	readonly type: PictureType;
}

/** The formats that the state tells of, by the extensions of their files. */
const FORMATS: Readonly<Record<string, SlidesImage["format"]>> = {
	".png": "png",
	".jpeg": "jpeg",
	".gif": "gif",
	".svg": "svg",
};

const known = new WeakMap<Uint8Array, SlidesImage>();

/** The image at `path` of the open presentation, or undefined where that holds none that Slides reads. */
export function storedImage(path: string): StoredImage | undefined {
	const bytes = documentPackage()?.parts.get(path);
	if (!(bytes instanceof Uint8Array)) return undefined;
	const type = pictureType(bytes);
	return type === undefined ? undefined : { bytes, type };
}

/** The format and size of the image at `path` of the open presentation, or undefined where that holds none that Slides reads. */
export function imageState(path: string): SlidesImage | undefined {
	const image = storedImage(path);
	if (image === undefined) return undefined;
	const before = known.get(image.bytes);
	if (before !== undefined) return before;
	const format = FORMATS[image.type.extension];
	const size = pictureSize(image.bytes, image.type.extension);
	if (format === undefined || size === undefined) return undefined;
	const state = { format, width: size.width, height: size.height };
	known.set(image.bytes, state);
	return state;
}
