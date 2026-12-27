import { loadPicture } from "./draw-picture.ts";
import type { ImageStep } from "./image-steps.ts";
import type { OfficePackage } from "./package.ts";
import { adjustedPicture } from "./picture-pixels.ts";
import { pictureType } from "./picture-type.ts";
import { sizedSvg } from "./svg-root.ts";

/** The pictures loaded so far, by the bytes of their files and then by the changes to their pixels. */
const loaded = new WeakMap<Uint8Array, Map<string, Promise<HTMLImageElement | undefined>>>();

async function load(
	bytes: Uint8Array,
	steps: readonly ImageStep[],
): Promise<HTMLImageElement | undefined> {
	const adjusted = steps.length === 0 ? undefined : await adjustedPicture(bytes, steps);
	if (adjusted !== undefined) {
		return loadPicture(adjusted, "image/png").catch(() => undefined);
	}
	const type = pictureType(bytes);
	if (type === undefined) return undefined;
	const drawn = type.extension === ".svg" ? sizedSvg(bytes) : bytes;
	return loadPicture(drawn, type.mediaType).catch(() => undefined);
}

/** The picture at a path of a presentation with its pixels changed by `steps`, ready to be drawn on the screen, or undefined for one that cannot be read. */
export async function screenPicture(
	pack: OfficePackage,
	path: string,
	steps: readonly ImageStep[] = [],
): Promise<HTMLImageElement | undefined> {
	const bytes = pack.parts.get(path);
	if (!(bytes instanceof Uint8Array)) return undefined;
	const versions = loaded.get(bytes) ?? new Map<string, Promise<HTMLImageElement | undefined>>();
	loaded.set(bytes, versions);
	const key = JSON.stringify(steps);
	const known = versions.get(key);
	if (known !== undefined) return known;
	const loading = load(bytes, steps);
	versions.set(key, loading);
	return loading;
}
