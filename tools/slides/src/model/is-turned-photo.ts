import { jpegSegments } from "./jpeg-segments.ts";

/** The marker of the segment that holds a photo's Exif data, and that name as a number. */
const APP1 = 0xe1;
const EXIF = 0x45786966;

/** Where the segment's TIFF data starts, after its name, and the tag there that tells how the camera was held. */
const TIFF = 6;
const ORIENTATION = 0x0112;
const UPRIGHT = 1;
/** The bytes that start little-endian TIFF data, and the length of a tag. */
const LITTLE_ENDIAN = 0x4949;
const TAG_LENGTH = 12;

/** The orientation that the first directory of TIFF data gives. */
function orientationAt(view: DataView, tiff: number): number {
	const isLittle = view.getUint16(tiff) === LITTLE_ENDIAN;
	const directory = tiff + view.getUint32(tiff + 4, isLittle);
	const count = view.getUint16(directory, isLittle);
	for (let index = 0; index < count; index += 1) {
		const tag = directory + 2 + index * TAG_LENGTH;
		if (view.getUint16(tag, isLittle) === ORIENTATION) return view.getUint16(tag + 8, isLittle);
	}
	return UPRIGHT;
}

/** Whether a JPEG photo's pixels are stored turned or mirrored, with a note for programs to turn them back, as phones store upright photos. */
export function isTurnedPhoto(bytes: Uint8Array): boolean {
	try {
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		for (const { marker, start } of jpegSegments(view)) {
			if (marker !== APP1 || view.getUint32(start) !== EXIF) continue;
			const orientation = orientationAt(view, start + TIFF);
			return orientation > UPRIGHT && orientation <= 8;
		}
		return false;
	} catch {
		// The file ends before it tells.
		return false;
	}
}
