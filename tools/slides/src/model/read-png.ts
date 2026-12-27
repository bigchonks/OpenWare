import { unzlibSync } from "fflate";
import type { ImagePixels } from "./adjust-pixels.ts";

/** Where the chunks of a PNG file start, after its signature. */
const FIRST_CHUNK = 8;
/** The bytes of a chunk besides its data: its length, its name and its checksum. */
const CHUNK_FRAME = 12;
/** The bytes of the first chunk, which describes the image. */
const HEADER_LENGTH = 13;

/** The most pixels that are read, so that a small file cannot fill the memory. */
const MOST_PIXELS = 2 ** 25;

/** How many bytes a pixel takes, by the number of its kind of colour: grey, colour, of a palette, and grey or colour with an opacity. */
const PIXEL_BYTES: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PALETTE = 3;

interface PngHeader {
	readonly width: number;
	readonly height: number;
	readonly colours: number;
	/** The bytes of a pixel. */
	readonly size: number;
}

/** The data of a file's chunks by their names, those of one name one after another. A chunk that goes on past the end of the file ends them. */
function chunksOf(bytes: Uint8Array): Map<string, Uint8Array[]> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const chunks = new Map<string, Uint8Array[]>();
	let at = FIRST_CHUNK;
	while (at + CHUNK_FRAME <= bytes.length) {
		const end = at + 8 + view.getUint32(at);
		if (end > bytes.length) break;
		const name = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
		chunks.set(name, [...(chunks.get(name) ?? []), bytes.subarray(at + 8, end)]);
		at = end + 4;
	}
	return chunks;
}

/** What the first chunk tells of an image, or undefined for one of a kind that is not read: with more or fewer than 8 bits for each channel, or interlaced. */
function readHeader(data: Uint8Array | undefined): PngHeader | undefined {
	if (data?.length !== HEADER_LENGTH) return undefined;
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const [width, height] = [view.getUint32(0), view.getUint32(4)];
	const [bits, colours = -1, , , interlacing] = data.subarray(8);
	const size = PIXEL_BYTES[colours];
	const isRead = bits === 8 && interlacing === 0 && size !== undefined;
	const isSized = width > 0 && height > 0 && width * height <= MOST_PIXELS;
	return isRead && isSized ? { width, height, colours, size } : undefined;
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
	const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
	let at = 0;
	for (const part of parts) {
		whole.set(part, at);
		at += part.length;
	}
	return whole;
}

/** The one of the bytes to the left, above and above to the left that is nearest to what they foretell. */
function paeth(left: number, above: number, corner: number): number {
	const foretold = left + above - corner;
	const [toLeft, toAbove, toCorner] = [left, above, corner].map((each) =>
		Math.abs(foretold - each),
	) as [number, number, number];
	if (toLeft <= toAbove && toLeft <= toCorner) return left;
	return toAbove <= toCorner ? above : corner;
}

/** What each filter of a row foretells of a byte from the ones to its left, above it and above to its left. */
const FILTERS: readonly ((left: number, above: number, corner: number) => number)[] = [
	() => 0,
	(left) => left,
	(_, above) => above,
	(left, above) => (left + above) >> 1,
	paeth,
];

/** Takes the filter off a row, in place. The one `above` it is plain already, and `size` is the bytes of a pixel. */
function unfilterRow(
	row: Uint8Array,
	above: Uint8Array,
	{ filter, size }: { filter: number; size: number },
): void {
	const foretell = FILTERS[filter];
	if (foretell === undefined) throw new Error("The picture has a filter that PNG does not");
	for (let at = 0; at < row.length; at += 1) {
		const left = row[at - size] ?? 0;
		const corner = above[at - size] ?? 0;
		row[at] = (row[at] ?? 0) + foretell(left, above[at] ?? 0, corner);
	}
}

/** The bytes of an image's pixels, from its rows that each start with the number of a filter. */
function unfiltered(rows: Uint8Array, { height, width, size }: PngHeader): Uint8Array {
	const length = width * size;
	const plain = new Uint8Array(length * height);
	let above = new Uint8Array(length);
	for (let index = 0; index < height; index += 1) {
		const from = index * (length + 1);
		const row = plain.subarray(index * length, (index + 1) * length);
		row.set(rows.subarray(from + 1, from + 1 + length));
		unfilterRow(row, above, { filter: rows[from] ?? 0, size });
		above = row;
	}
	return plain;
}

type Pixel = readonly [red: number, green: number, blue: number, opacity: number];

/** What tells the colour of the pixel whose bytes start at a place. */
function pixelReader(
	{ colours }: PngHeader,
	bytes: Uint8Array,
	chunks: ReadonlyMap<string, readonly Uint8Array[]>,
): (at: number) => Pixel {
	const [palette, opacities] = ["PLTE", "tRNS"].map((name) => chunks.get(name)?.[0]);
	const byte = (at: number) => bytes[at] ?? 0;
	const isGrey = colours === 0 || colours === 4;
	if (colours === PALETTE) {
		return (at) => {
			const index = byte(at);
			const [red = 0, green = 0, blue = 0] = palette?.subarray(index * 3, index * 3 + 3) ?? [];
			return [red, green, blue, opacities?.[index] ?? 255];
		};
	}
	if (isGrey) {
		return (at) => [byte(at), byte(at), byte(at), colours === 4 ? byte(at + 1) : 255];
	}
	return (at) => [byte(at), byte(at + 1), byte(at + 2), colours === 6 ? byte(at + 3) : 255];
}

/** The pixels of a PNG picture, without a browser. Undefined for one of a kind that is not read, and throws for a damaged one. */
export function readPng(bytes: Uint8Array): ImagePixels | undefined {
	const chunks = chunksOf(bytes);
	const header = readHeader(chunks.get("IHDR")?.[0]);
	if (header === undefined) return undefined;
	const { width, height, size } = header;
	// The space given is all that it may fill, whatever the file holds.
	const rows = new Uint8Array((width * size + 1) * height);
	const filled = unzlibSync(joined(chunks.get("IDAT") ?? []), { out: rows });
	if (filled.length < rows.length) throw new Error("The picture ends too early");
	const pixelAt = pixelReader(header, unfiltered(rows, header), chunks);
	const pixels = new Uint8ClampedArray(width * height * 4);
	for (let index = 0; index < width * height; index += 1) {
		pixels.set(pixelAt(index * size), index * 4);
	}
	return { width, height, pixels };
}
