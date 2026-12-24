import { jpegSegments } from "./jpeg-segments.ts";

/** How many pixels a picture has in an inch, across and down. */
export interface Resolution {
	readonly x: number;
	readonly y: number;
}

/** The resolution of a picture that records none. */
const USUAL: Resolution = { x: 96, y: 96 };

/** The resolutions that are taken for one. A file that records any other holds a mistake. */
const PLAUSIBLE = { least: 10, most: 10_000 };

const INCHES_PER_METRE = 39.370_078_74;
const CENTIMETRES_PER_INCH = 2.54;

/** The names of a PNG file's chunks as numbers: the one with its resolution, and the first with pixels. */
const PHYS = 0x70485973;
const IDAT = 0x49444154;

/** Where a BMP file gives the pixels in a metre. */
const BMP_RESOLUTION = 38;

/** The marker of the segment that a JFIF file starts with, and that name as a number. */
const APP0 = 0xe0;
const JFIF = 0x4a464946;

function perMetre(x: number, y: number): Resolution {
	return { x: x / INCHES_PER_METRE, y: y / INCHES_PER_METRE };
}

function pngResolution(view: DataView): Resolution | undefined {
	let at = 8;
	while (view.getUint32(at + 4) !== IDAT) {
		// Its last byte tells whether the numbers are pixels in a metre or only the shape of a pixel.
		if (view.getUint32(at + 4) === PHYS && view.getUint8(at + 16) === 1) {
			return perMetre(view.getUint32(at + 8), view.getUint32(at + 12));
		}
		at += 12 + view.getUint32(at);
	}
	return undefined;
}

function jpegResolution(view: DataView): Resolution | undefined {
	for (const { marker, start } of jpegSegments(view)) {
		if (marker !== APP0 || view.getUint32(start) !== JFIF) continue;
		const unit = view.getUint8(start + 7);
		if (unit !== 1 && unit !== 2) return undefined;
		const scale = unit === 1 ? 1 : CENTIMETRES_PER_INCH;
		return { x: view.getUint16(start + 8) * scale, y: view.getUint16(start + 10) * scale };
	}
	return undefined;
}

function bmpResolution(view: DataView): Resolution {
	return perMetre(view.getInt32(BMP_RESOLUTION, true), view.getInt32(BMP_RESOLUTION + 4, true));
}

const READERS: Readonly<Record<string, (view: DataView) => Resolution | undefined>> = {
	".png": pngResolution,
	".jpeg": jpegResolution,
	".bmp": bmpResolution,
};

function isPlausible(perInch: number): boolean {
	return perInch >= PLAUSIBLE.least && perInch <= PLAUSIBLE.most;
}

/** The resolution that a picture's file records, its kind told by its extension, or 96 dpi when it records none. */
export function pictureResolution(bytes: Uint8Array, extension: string): Resolution {
	try {
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const { x, y } = READERS[extension]?.(view) ?? USUAL;
		return isPlausible(x) && isPlausible(y) ? { x, y } : USUAL;
	} catch {
		// The file ends before it gives one.
		return USUAL;
	}
}
