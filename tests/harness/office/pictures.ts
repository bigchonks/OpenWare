import { inflateSync } from "node:zlib";
import { parseXml } from "./xml.ts";

// Pictures as Office files store them: the format and size of a PNG, JPEG, GIF or SVG file, and the
// pixels of a PNG. JPEG pixels are not read.

/** A picture file's format and size: PNG, JPEG and GIF from their headers, SVG from its root's width and height. */
export interface ImageInfo {
	readonly format: "png" | "jpeg" | "gif" | "svg" | "other";
	readonly width: number;
	readonly height: number;
}

const u16 = (bytes: Uint8Array, at: number) => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
const u32 = (bytes: Uint8Array, at: number) => u16(bytes, at) * 65_536 + u16(bytes, at + 2);
const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
	signature.every((byte, index) => bytes[index] === byte);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A JPEG's size from its first start-of-frame segment. */
function jpegSize(bytes: Uint8Array): ImageInfo {
	let at = 2;
	while (at + 9 < bytes.length) {
		if (bytes[at] !== 0xff) break;
		const marker = bytes[at + 1] ?? 0;
		if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
			at += marker === 0xff ? 1 : 2;
			continue;
		}
		const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
		if (frame) return { format: "jpeg", width: u16(bytes, at + 7), height: u16(bytes, at + 5) };
		at += 2 + u16(bytes, at + 2);
	}
	throw new Error("The JPEG has no start-of-frame segment");
}

function svgSize(bytes: Uint8Array): ImageInfo {
	const root = parseXml(new TextDecoder().decode(bytes));
	const length = (name: string, index: number) => {
		const given = Number.parseFloat(root.attributes[name] ?? "");
		if (!Number.isNaN(given)) return given;
		return Number((root.attributes.viewBox ?? "").trim().split(/[\s,]+/)[index] ?? 0);
	};
	return { format: "svg", width: length("width", 2), height: length("height", 3) };
}

/** What a picture file is, and its pixel size. */
export function imageInfo(bytes: Uint8Array): ImageInfo {
	if (startsWith(bytes, PNG))
		return { format: "png", width: u32(bytes, 16), height: u32(bytes, 20) };
	if (startsWith(bytes, [0xff, 0xd8])) return jpegSize(bytes);
	if (startsWith(bytes, [0x47, 0x49, 0x46])) {
		const le = (at: number) => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
		return { format: "gif", width: le(6), height: le(8) };
	}
	const head = new TextDecoder().decode(bytes.subarray(0, 512));
	if (/<svg[\s>]/.test(head)) return svgSize(bytes);
	return { format: "other", width: 0, height: 0 };
}

/** A decoded PNG: its size and each pixel's colour as #RRGGBB and opacity from 0 to 255, counting from the top-left pixel. */
export interface PngPixels {
	readonly width: number;
	readonly height: number;
	colour(x: number, y: number): string;
	/** 0 for a transparent pixel, 255 for an opaque one. */
	alpha(x: number, y: number): number;
}

interface PngHeader {
	readonly width: number;
	readonly height: number;
	readonly depth: number;
	readonly type: number;
	readonly interlaced: boolean;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** The seven passes of Adam7 interlacing: first column and row, then the steps between them. */
const ADAM7 = [
	[0, 0, 8, 8],
	[4, 0, 8, 8],
	[0, 4, 4, 8],
	[2, 0, 4, 4],
	[0, 2, 2, 4],
	[1, 0, 2, 2],
	[0, 1, 1, 2],
] as const;

function pngChunks(bytes: Uint8Array): {
	header: PngHeader;
	palette: Uint8Array;
	/** tRNS: a palette's opacities, or the one transparent colour of a picture without an alpha channel. */
	clear: Uint8Array | undefined;
	data: Uint8Array;
} {
	if (!startsWith(bytes, PNG)) throw new Error("Not a PNG file");
	const parts: Uint8Array[] = [];
	let header: PngHeader | undefined;
	let palette: Uint8Array = new Uint8Array();
	let clear: Uint8Array | undefined;
	for (let at = 8; at + 8 <= bytes.length; ) {
		const length = u32(bytes, at);
		const kind = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
		const data = bytes.subarray(at + 8, at + 8 + length);
		at += 12 + length;
		if (kind === "IHDR") {
			const [depth = 8, type = 2, , , interlace = 0] = data.subarray(8, 13);
			header = {
				width: u32(data, 0),
				height: u32(data, 4),
				depth,
				type,
				interlaced: interlace === 1,
			};
		} else if (kind === "PLTE") palette = data;
		else if (kind === "tRNS") clear = data;
		else if (kind === "IDAT") parts.push(data);
		else if (kind === "IEND") break;
	}
	if (header === undefined) throw new Error("The PNG has no IHDR chunk");
	const data = new Uint8Array(inflateSync(Buffer.concat(parts)));
	return { header, palette, clear, data };
}

function paeth(left: number, up: number, corner: number): number {
	const estimate = left + up - corner;
	const [a, b, c] = [
		Math.abs(estimate - left),
		Math.abs(estimate - up),
		Math.abs(estimate - corner),
	];
	if (a <= b && a <= c) return left;
	return b <= c ? up : corner;
}

/** What a PNG filter predicts a byte from the bytes to its left, above it and above to the left. */
function predicted(filter: number, left: number, up: number, corner: number): number {
	switch (filter) {
		case 1:
			return left;
		case 2:
			return up;
		case 3:
			return (left + up) >> 1;
		case 4:
			return paeth(left, up, corner);
		default:
			return 0;
	}
}

function unfilterRow(filter: number, row: Uint8Array, previous: Uint8Array, step: number): void {
	for (let i = 0; i < row.length; i++) {
		const left = i >= step ? (row[i - step] ?? 0) : 0;
		const corner = i >= step ? (previous[i - step] ?? 0) : 0;
		row[i] = ((row[i] ?? 0) + predicted(filter, left, previous[i] ?? 0, corner)) & 0xff;
	}
}

/** The scanlines of an image or interlace pass `width` x `height` pixels from `at` in `data`, filters undone, and where the next pass starts. */
function scanlines(
	data: Uint8Array,
	at: number,
	size: readonly [number, number],
	bits: number,
): { rows: Uint8Array[]; end: number } {
	const [width, height] = size;
	if (width === 0 || height === 0) return { rows: [], end: at };
	const stride = Math.ceil((width * bits) / 8);
	const step = Math.max(1, Math.ceil(bits / 8));
	const rows: Uint8Array[] = [];
	let previous = new Uint8Array(stride);
	let end = at;
	for (let y = 0; y < height; y++) {
		const row = data.slice(end + 1, end + 1 + stride);
		unfilterRow(data[end] ?? 0, row, previous, step);
		rows.push(row);
		previous = row;
		end += 1 + stride;
	}
	return { rows, end };
}

/** One pixel's samples from a scanline, each scaled to 0 to 255. */
function samples(row: Uint8Array, x: number, header: PngHeader): number[] {
	const channels = CHANNELS[header.type] ?? 3;
	if (header.depth < 8) {
		const bit = x * header.depth;
		const value =
			((row[bit >> 3] ?? 0) >> (8 - header.depth - (bit % 8))) & ((1 << header.depth) - 1);
		return [header.type === 3 ? value : Math.round((value * 255) / ((1 << header.depth) - 1))];
	}
	const bytes = header.depth / 8;
	return Array.from({ length: channels }, (_, c) => row[(x * channels + c) * bytes] ?? 0);
}

function rgb(values: readonly number[], header: PngHeader, palette: Uint8Array): number[] {
	const [first = 0, second = 0, third = 0] = values;
	if (header.type === 3) return [0, 1, 2].map((c) => palette[first * 3 + c] ?? 0);
	if (header.type === 0 || header.type === 4) return [first, first, first];
	return [first, second, third];
}

/** One pixel's opacity from 0 to 255: its alpha channel's, its palette entry's, or 0 where it has the colour tRNS names. */
function opacity(values: readonly number[], header: PngHeader, clear?: Uint8Array): number {
	if (header.type === 4) return values[1] ?? 255;
	if (header.type === 6) return values[3] ?? 255;
	if (clear === undefined) return 255;
	if (header.type === 3) return clear[values[0] ?? 0] ?? 255;
	const byte = header.depth === 16 ? 0 : 1;
	const scale = header.depth < 8 ? 255 / ((1 << header.depth) - 1) : 1;
	const named = values.every(
		(value, c) => value === Math.round((clear[c * 2 + byte] ?? 0) * scale),
	);
	return named ? 0 : 255;
}

/** Decodes a PNG of any colour type and bit depth, interlaced or not. */
export function decodePng(bytes: Uint8Array): PngPixels {
	const { header, palette, clear, data } = pngChunks(bytes);
	const { width, height } = header;
	const pixels = new Uint8Array(width * height * 3);
	const alphas = new Uint8Array(width * height);
	const bits = (CHANNELS[header.type] ?? 3) * header.depth;
	const passes = header.interlaced ? ADAM7 : ([[0, 0, 1, 1]] as const);
	let at = 0;
	for (const [x0, y0, dx, dy] of passes) {
		const size = [Math.ceil((width - x0) / dx), Math.ceil((height - y0) / dy)] as const;
		const { rows, end } = scanlines(data, at, [Math.max(0, size[0]), Math.max(0, size[1])], bits);
		at = end;
		rows.forEach((row, py) => {
			for (let px = 0; px < size[0]; px++) {
				const index = (y0 + py * dy) * width + x0 + px * dx;
				const values = samples(row, px, header);
				pixels.set(rgb(values, header, palette), index * 3);
				alphas[index] = opacity(values, header, clear);
			}
		});
	}
	const hex = (value: number) => value.toString(16).padStart(2, "0").toUpperCase();
	return {
		width,
		height,
		colour: (x, y) => {
			const index = (Math.floor(y) * width + Math.floor(x)) * 3;
			return `#${[0, 1, 2].map((c) => hex(pixels[index + c] ?? 0)).join("")}`;
		},
		alpha: (x, y) => alphas[Math.floor(y) * width + Math.floor(x)] ?? 0,
	};
}

/** Whether two files hold the same bytes. */
export function sameBytes(one: Uint8Array, other: Uint8Array): boolean {
	return one.length === other.length && one.every((byte, index) => byte === other[index]);
}
