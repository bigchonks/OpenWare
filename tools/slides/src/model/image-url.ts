import { documentPackage } from "./document.ts";

const IMAGE_TYPES: Readonly<Record<string, string>> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	bmp: "image/bmp",
	webp: "image/webp",
	svg: "image/svg+xml",
};

const imageUrls = new WeakMap<Uint8Array, string>();

/** An address that shows the image at `path` in the open presentation, or undefined for a format browsers do not draw. */
export function imageUrl(path: string): string | undefined {
	const part = documentPackage()?.parts.get(path);
	const type = IMAGE_TYPES[path.split(".").at(-1)?.toLowerCase() ?? ""];
	if (!(part instanceof Uint8Array) || type === undefined) return undefined;
	const known = imageUrls.get(part);
	if (known !== undefined) return known;
	const url = URL.createObjectURL(new Blob([part.slice()], { type }));
	imageUrls.set(part, url);
	return url;
}
