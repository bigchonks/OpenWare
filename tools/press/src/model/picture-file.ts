import { parseXml } from "./parse-xml.ts";
import type { XmlElement } from "./xml.ts";

/** What a picture file is, and how large it is in pixels. */
export interface PictureInfo {
	readonly extension: "png" | "jpeg" | "gif" | "bmp" | "svg";
	/** Its media type. */
	readonly type: string;
	readonly width: number;
	readonly height: number;
	/** How many of its pixels make an inch. */
	readonly resolution: number;
}

/** The files a picture is chosen from. */
export const PICTURE_FILES = [".png", ".jpg", ".jpeg", ".gif", ".bmp", ".svg"];

type Size = Pick<PictureInfo, "width" | "height">;

/** The size of an SVG picture that sets none, in pixels, as browsers draw it. */
const USUAL_SVG: Size = { width: 300, height: 150 };

function startsWith(bytes: Uint8Array, start: readonly number[]): boolean {
	return start.every((byte, at) => bytes[at] === byte);
}

function viewOf(bytes: Uint8Array): DataView {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_END = [0x49, 0x45, 0x4e, 0x44];

function pngSize(bytes: Uint8Array): Size {
	const view = viewOf(bytes);
	// The last chunk, IEND, is empty: its name and checksum are the last eight bytes.
	if (!startsWith(bytes.slice(-8), PNG_END)) throw new Error("The picture is cut off");
	return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The pixels in an inch of a picture that gives none, as browsers draw it. */
const USUAL_RESOLUTION = 96;

const INCHES_IN_METRE = 100 / 2.54;

/** The pixels in an inch that a PNG picture gives in its pHYs, which counts them in a metre and stands before its first IDAT. */
function pngResolution(bytes: Uint8Array): number | undefined {
	const view = viewOf(bytes);
	let at = PNG_START.length;
	while (at + 12 < bytes.length) {
		const name = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
		if (name === "IDAT") return undefined;
		if (name === "pHYs") return view.getUint32(at + 8) / INCHES_IN_METRE;
		at += 12 + view.getUint32(at);
	}
	return undefined;
}

/** The pixels in an inch that a JPEG picture gives in the JFIF segment it starts with, which counts them in an inch or a centimetre. */
function jpegResolution(bytes: Uint8Array): number | undefined {
	if (new TextDecoder().decode(bytes.subarray(6, 10)) !== "JFIF") return undefined;
	const view = viewOf(bytes);
	const inInch: Readonly<Record<number, number>> = { 1: 1, 2: 2.54 };
	return view.getUint16(14) * (inInch[view.getUint8(13)] ?? 0);
}

function gifSize(bytes: Uint8Array): Size {
	const view = viewOf(bytes);
	return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
}

function bmpSize(bytes: Uint8Array): Size {
	const view = viewOf(bytes);
	// A picture whose rows go from the top down has a height below 0.
	return { width: view.getInt32(18, true), height: Math.abs(view.getInt32(22, true)) };
}

/** Whether a JPEG marker starts a frame, whose segment tells the size. */
function startsFrame(marker: number): boolean {
	const isTable = [0xc4, 0xc8, 0xcc].includes(marker);
	return marker >= 0xc0 && marker <= 0xcf && !isTable;
}

/** Goes from segment to segment of a JPEG picture to the one that tells its size. */
function jpegSize(bytes: Uint8Array): Size {
	const view = viewOf(bytes);
	let at = 2;
	while (view.getUint8(at) === 0xff) {
		const marker = view.getUint8(at + 1);
		if (startsFrame(marker)) {
			return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
		}
		// A marker may have more bytes of 0xFF before it.
		at += marker === 0xff ? 1 : 2 + view.getUint16(at + 2);
	}
	throw new Error("The picture has no frame");
}

/** The pixels in the units that SVG lengths have. */
const SVG_UNITS: Readonly<Record<string, number>> = {
	px: 1,
	pt: 96 / 72,
	pc: 16,
	in: 96,
	cm: 96 / 2.54,
	mm: 96 / 25.4,
};

/** The pixels of an SVG length, or undefined for a share of the room it gets. */
function svgLength(value: string | undefined): number | undefined {
	const [, number = "", unit = "px"] =
		/^\s*([\d.]+)\s*(px|pt|pc|in|cm|mm)?\s*$/.exec(value ?? "") ?? [];
	const length = Number.parseFloat(number) * (SVG_UNITS[unit] ?? 1);
	return length > 0 ? length : undefined;
}

function svgSize({ name, attributes }: XmlElement): Size {
	if (name.split(":").at(-1) !== "svg") throw new Error("The file is no SVG picture");
	const box = (attributes.viewBox ?? "").trim().split(/[\s,]+/);
	const width = svgLength(attributes.width) ?? svgLength(box[2]) ?? USUAL_SVG.width;
	const height = svgLength(attributes.height) ?? svgLength(box[3]) ?? USUAL_SVG.height;
	return { width, height };
}

const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
/** Where a WebP file names its kind, after RIFF and its length. */
const WEBP_AT = 8;

/** Whether a file is a WebP picture, which Office files do not hold. */
export function isWebp(bytes: Uint8Array): boolean {
	return startsWith(bytes, RIFF) && startsWith(bytes.subarray(WEBP_AT), WEBP);
}

interface Format extends Pick<PictureInfo, "extension" | "type"> {
	readonly start: readonly number[];
	size(bytes: Uint8Array): Size;
	/** The pixels in an inch that the file gives, if it does. */
	resolution?(bytes: Uint8Array): number | undefined;
}

const FORMATS: readonly Format[] = [
	{
		...{ extension: "png", type: "image/png", start: PNG_START },
		...{ size: pngSize, resolution: pngResolution },
	},
	{
		...{ extension: "jpeg", type: "image/jpeg", start: [0xff, 0xd8, 0xff] },
		...{ size: jpegSize, resolution: jpegResolution },
	},
	{ extension: "gif", type: "image/gif", start: [0x47, 0x49, 0x46, 0x38], size: gifSize },
	{ extension: "bmp", type: "image/bmp", start: [0x42, 0x4d], size: bmpSize },
];

/** The document type that many programs start an SVG file with, which says nothing of the picture. */
const DOCUMENT_TYPE = /<!DOCTYPE(?:[^>[]|\[[^\]]*\])*>/;

function parseSvg(bytes: Uint8Array): XmlElement {
	const text = new TextDecoder().decode(bytes);
	return parseXml(new TextEncoder().encode(text.replace(DOCUMENT_TYPE, "")));
}

const SVG: Format = {
	extension: "svg",
	type: "image/svg+xml",
	start: [],
	size: (bytes) => svgSize(parseSvg(bytes)),
};

/** What a file holds that is a picture by its first bytes, or undefined for one that is none or is damaged. */
export function readPicture(bytes: Uint8Array): PictureInfo | undefined {
	const format = FORMATS.find(({ start }) => startsWith(bytes, start)) ?? SVG;
	try {
		const { width, height } = format.size(bytes);
		const { extension, type } = format;
		if (!(width > 0 && height > 0)) return undefined;
		// A file rounds what it gives, such as 3,780 pixels in a metre for 96 in an inch.
		const resolution = Math.round(format.resolution?.(bytes) ?? 0) || USUAL_RESOLUTION;
		return { extension, type, width, height, resolution };
	} catch {
		return undefined;
	}
}
