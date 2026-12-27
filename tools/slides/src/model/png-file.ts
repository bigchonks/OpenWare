import { zlibSync } from "fflate";
import { pngChunk } from "./png-chunk.ts";

/** The bytes that every PNG file starts with. */
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const BITS_PER_CHANNEL = 8;

/** What a pixel's bytes are, by the numbers that PNG gives them. */
const COLOUR_TYPES = { palette: 3, "red-green-blue-alpha": 6 } as const;

interface PngPicture {
	readonly width: number;
	readonly height: number;
	readonly colours: keyof typeof COLOUR_TYPES;
	/** The red, green and blue of each colour of a palette, one after another. */
	readonly palette?: Uint8Array;
	/** The bytes of its pixels, row by row. */
	readonly pixels: Uint8Array;
}

function header({ width, height, colours }: PngPicture): Uint8Array {
	const data = new Uint8Array(13);
	const view = new DataView(data.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	view.setUint8(8, BITS_PER_CHANNEL);
	view.setUint8(9, COLOUR_TYPES[colours]);
	return data;
}

/** The rows of a picture, each after the byte that names its filter, which is none. */
function filteredRows({ height, pixels }: PngPicture): Uint8Array {
	const length = pixels.length / height;
	const rows = new Uint8Array(pixels.length + height);
	for (let row = 0; row < height; row += 1) {
		rows.set(pixels.subarray(row * length, (row + 1) * length), row * (length + 1) + 1);
	}
	return rows;
}

/** A PNG file of a picture. */
export function pngFile(picture: PngPicture): Uint8Array {
	const { palette } = picture;
	return Uint8Array.from([
		...SIGNATURE,
		...pngChunk("IHDR", header(picture)),
		...(palette === undefined ? [] : pngChunk("PLTE", palette)),
		...pngChunk("IDAT", zlibSync(filteredRows(picture))),
		...pngChunk("IEND", new Uint8Array(0)),
	]);
}
