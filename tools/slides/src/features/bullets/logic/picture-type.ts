/** A kind of picture: the extension its part of a file takes, and its media type. */
export interface PictureType {
	readonly extension: string;
	readonly mediaType: string;
}

/** The kinds of picture that start with bytes of their own. */
const SIGNATURES: readonly (PictureType & { readonly start: readonly number[] })[] = [
	{
		extension: ".png",
		mediaType: "image/png",
		start: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
	},
	{ extension: ".jpeg", mediaType: "image/jpeg", start: [0xff, 0xd8, 0xff] },
	{ extension: ".gif", mediaType: "image/gif", start: [0x47, 0x49, 0x46, 0x38] },
];

const BMP: PictureType = { extension: ".bmp", mediaType: "image/bmp" };
const SVG: PictureType = { extension: ".svg", mediaType: "image/svg+xml" };

/** Where a BMP file gives the length of its second header, and the lengths there are. */
const BMP_HEADER = 14;
const BMP_HEADERS: ReadonlySet<number | undefined> = new Set([12, 40, 52, 56, 64, 108, 124]);

/** How much of a file is read to find the svg element, which only comments and the like come before. */
const MOST_BEFORE_SVG = 65_536;

function isBmp(bytes: Uint8Array): boolean {
	return bytes[0] === 0x42 && bytes[1] === 0x4d && BMP_HEADERS.has(bytes[BMP_HEADER]);
}

function isSvg(bytes: Uint8Array): boolean {
	const text = new TextDecoder().decode(bytes.subarray(0, MOST_BEFORE_SVG));
	const root = text.replace(/<\?[^>]*\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/g, "").trimStart();
	return /^<(\w+:)?svg[\s>/]/.test(root);
}

/** The kind of picture that a file holds, told by its content, or undefined when it is none that a bullet can be. */
export function pictureType(bytes: Uint8Array): PictureType | undefined {
	const known = SIGNATURES.find(({ start }) => start.every((byte, at) => bytes[at] === byte));
	if (known !== undefined) return { extension: known.extension, mediaType: known.mediaType };
	if (isBmp(bytes)) return BMP;
	return isSvg(bytes) ? SVG : undefined;
}
