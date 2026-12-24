import { isSvg } from "./svg-root.ts";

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
const WEBP: PictureType = { extension: ".webp", mediaType: "image/webp" };
const SVG: PictureType = { extension: ".svg", mediaType: "image/svg+xml" };

/** Where a BMP file gives the length of its second header, and the lengths there are. */
const BMP_HEADER = 14;
const BMP_HEADERS: ReadonlySet<number | undefined> = new Set([12, 40, 52, 56, 64, 108, 124]);

/** The names that a WebP file starts with, around its length. */
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP_NAME = [0x57, 0x45, 0x42, 0x50];
const WEBP_NAME_AT = 8;

function holds(bytes: Uint8Array, expected: readonly number[], from = 0): boolean {
	return expected.every((byte, at) => bytes[from + at] === byte);
}

function isBmp(bytes: Uint8Array): boolean {
	return bytes[0] === 0x42 && bytes[1] === 0x4d && BMP_HEADERS.has(bytes[BMP_HEADER]);
}

function isWebp(bytes: Uint8Array): boolean {
	return holds(bytes, RIFF) && holds(bytes, WEBP_NAME, WEBP_NAME_AT);
}

/** The kind of picture that a file holds, told by its content, or undefined when it is none that Slides reads. */
export function pictureType(bytes: Uint8Array): PictureType | undefined {
	const known = SIGNATURES.find(({ start }) => holds(bytes, start));
	if (known !== undefined) return { extension: known.extension, mediaType: known.mediaType };
	if (isBmp(bytes)) return BMP;
	if (isWebp(bytes)) return WEBP;
	return isSvg(bytes) ? SVG : undefined;
}
