import { loadPicture } from "./draw-picture.ts";
import type { OfficePackage } from "./package.ts";
import { pictureType } from "./picture-type.ts";
import { sizedSvg } from "./svg-root.ts";

/** The pictures loaded so far, by the bytes of their files. */
const loaded = new WeakMap<Uint8Array, Promise<HTMLImageElement | undefined>>();

async function load(bytes: Uint8Array): Promise<HTMLImageElement | undefined> {
	const type = pictureType(bytes);
	if (type === undefined) return undefined;
	const drawn = type.extension === ".svg" ? sizedSvg(bytes) : bytes;
	return loadPicture(drawn, type.mediaType).catch(() => undefined);
}

/** The picture at a path of a presentation, ready to be drawn on the screen, or undefined for one that cannot be read. */
export async function screenPicture(
	pack: OfficePackage,
	path: string,
): Promise<HTMLImageElement | undefined> {
	const bytes = pack.parts.get(path);
	if (!(bytes instanceof Uint8Array)) return undefined;
	const known = loaded.get(bytes);
	if (known !== undefined) return known;
	const loading = load(bytes);
	loaded.set(bytes, loading);
	return loading;
}
