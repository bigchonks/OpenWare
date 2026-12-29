import { zlibSync } from "fflate";
import { canDraw, canvasOf } from "./draw-picture.ts";
import type { Pixels } from "./pixels.ts";

/** The bytes that every PNG file starts with. */
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** What an IHDR says after the size: 8 bits for each of red, green, blue and opacity, packed and filtered as usual, row after row. */
const FORMAT = [8, 6, 0, 0, 0];

/** The bytes of a pixel. */
const CHANNELS = 4;

/** The filter of a row that holds how each pixel differs from the one before it. */
const DIFFERENCES = 1;

const CHECK_POLYNOMIAL = 0xedb88320;

/** What each byte adds to the checksum of a chunk. */
const CHECKS = Uint32Array.from({ length: 256 }, (_, byte) => {
	let check = byte;
	for (let bit = 0; bit < 8; bit += 1) {
		check = (check & 1) === 1 ? CHECK_POLYNOMIAL ^ (check >>> 1) : check >>> 1;
	}
	return check;
});

function checksum(bytes: Uint8Array): number {
	let check = 0xffffffff;
	for (const byte of bytes) check = (CHECKS[(check ^ byte) & 0xff] ?? 0) ^ (check >>> 8);
	return ~check >>> 0;
}

/** Numbers of four bytes each, the highest byte first. */
function longs(...values: readonly number[]): Uint8Array {
	const view = new DataView(new ArrayBuffer(values.length * 4));
	values.forEach((value, index) => {
		view.setUint32(index * 4, value);
	});
	return new Uint8Array(view.buffer);
}

function joined(parts: readonly (Uint8Array | readonly number[])[]): Uint8Array {
	const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
	let at = 0;
	for (const part of parts) {
		whole.set(part, at);
		at += part.length;
	}
	return whole;
}

function chunk(name: string, data: Uint8Array): Uint8Array {
	const named = joined([new TextEncoder().encode(name), data]);
	return joined([longs(data.length), named, longs(checksum(named))]);
}

/** The rows of a picture, each after the filter that it is written with. */
function filteredRows({ width, height, data }: Pixels): Uint8Array {
	const length = width * CHANNELS;
	const rows = new Uint8Array((length + 1) * height);
	for (let row = 0; row < height; row += 1) {
		const pixels = data.subarray(row * length, (row + 1) * length);
		const start = row * (length + 1);
		rows[start] = DIFFERENCES;
		for (let at = 0; at < length; at += 1) {
			rows[start + 1 + at] = (pixels[at] ?? 0) - (pixels[at - CHANNELS] ?? 0);
		}
	}
	return rows;
}

function encodePng(pixels: Pixels): Uint8Array {
	const { width, height } = pixels;
	return joined([
		SIGNATURE,
		chunk("IHDR", joined([longs(width, height), FORMAT])),
		chunk("IDAT", zlibSync(filteredRows(pixels))),
		chunk("IEND", new Uint8Array()),
	]);
}

/** A PNG file of pixels as a browser makes it. */
export async function drawnPng({ width, height, data }: Pixels): Promise<Blob> {
	const { canvas, context } = canvasOf(width, height);
	context.putImageData(new ImageData(data, width, height), 0, 0);
	return canvas.convertToBlob({ type: "image/png" });
}

/** The bytes of a PNG file of pixels, made without holding up the window where there is one. */
export async function pngFile(pixels: Pixels): Promise<Uint8Array> {
	if (!canDraw()) return encodePng(pixels);
	const drawn = await drawnPng(pixels);
	return new Uint8Array(await drawn.arrayBuffer());
}
