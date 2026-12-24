import { parseXml } from "./parse-xml.ts";
import type { XmlElement } from "./xml.ts";

/** What a picture file is, and how large it is in pixels. */
export interface PictureInfo {
	readonly extension: "png" | "jpeg" | "gif" | "bmp" | "svg";
	/** Its media type. */
	readonly type: string;
	readonly width: number;
	readonly height: number;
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

/** The number an SVG length starts with, or undefined for a share of the room it gets. */
function svgLength(value: string | undefined): number | undefined {
	const [, number = ""] = /^\s*([\d.]+)\s*(?:px|pt|pc|in|cm|mm)?\s*$/.exec(value ?? "") ?? [];
	const length = Number.parseFloat(number);
	return length > 0 ? length : undefined;
}

function svgSize({ name, attributes }: XmlElement): Size {
	if (name.split(":").at(-1) !== "svg") throw new Error("The file is no SVG picture");
	const box = (attributes.viewBox ?? "").trim().split(/[\s,]+/);
	const width = svgLength(attributes.width) ?? svgLength(box[2]) ?? USUAL_SVG.width;
	const height = svgLength(attributes.height) ?? svgLength(box[3]) ?? USUAL_SVG.height;
	return { width, height };
}

interface Format extends Pick<PictureInfo, "extension" | "type"> {
	readonly start: readonly number[];
	size(bytes: Uint8Array): Size;
}

const FORMATS: readonly Format[] = [
	{ extension: "png", type: "image/png", start: PNG_START, size: pngSize },
	{ extension: "jpeg", type: "image/jpeg", start: [0xff, 0xd8, 0xff], size: jpegSize },
	{ extension: "gif", type: "image/gif", start: [0x47, 0x49, 0x46, 0x38], size: gifSize },
	{ extension: "bmp", type: "image/bmp", start: [0x42, 0x4d], size: bmpSize },
];

const SVG: Format = {
	extension: "svg",
	type: "image/svg+xml",
	start: [],
	size: (bytes) => svgSize(parseXml(bytes)),
};

/** What a file holds that is a picture by its first bytes, or undefined for one that is none or is damaged. */
export function readPicture(bytes: Uint8Array): PictureInfo | undefined {
	const format = FORMATS.find(({ start }) => startsWith(bytes, start)) ?? SVG;
	try {
		const { width, height } = format.size(bytes);
		const { extension, type } = format;
		return width > 0 && height > 0 ? { extension, type, width, height } : undefined;
	} catch {
		return undefined;
	}
}
