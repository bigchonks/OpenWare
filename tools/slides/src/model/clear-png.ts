import { zlibSync } from "fflate";
import { pngChunk } from "./png-chunk.ts";

/** The bytes that every PNG file starts with. */
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const BITS_PER_CHANNEL = 8;
const RED_GREEN_BLUE_ALPHA = 6;

/** The header of a picture one pixel wide and high. */
function header(): Uint8Array {
	const data = new Uint8Array(13);
	const view = new DataView(data.buffer);
	view.setUint32(0, 1);
	view.setUint32(4, 1);
	view.setUint8(8, BITS_PER_CHANNEL);
	view.setUint8(9, RED_GREEN_BLUE_ALPHA);
	return data;
}

/** A PNG file of one transparent pixel. */
export function clearPng(): Uint8Array {
	// The only row: the byte that names its filter, then the pixel's four channels, all of them 0.
	const row = new Uint8Array(5);
	return Uint8Array.from([
		...SIGNATURE,
		...pngChunk("IHDR", header()),
		...pngChunk("IDAT", zlibSync(row)),
		...pngChunk("IEND", new Uint8Array(0)),
	]);
}
