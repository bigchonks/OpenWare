import { crc32, deflateRawSync, deflateSync, inflateRawSync } from "node:zlib";

// ZIP archives, which Office Open XML packages are, and PNG pictures, made and read with node:zlib.

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
/** 1 January 1980, the first date a ZIP entry can have, so the same files make the same bytes. */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
/** Bit 11 of an entry's flags: its name is UTF-8. */
const UTF8 = 0x0800;

function view(bytes: Uint8Array): DataView {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function endRecord(data: DataView): number {
	for (let at = data.byteLength - 22; at >= Math.max(0, data.byteLength - 65_557); at--) {
		if (data.getUint32(at, true) === END) return at;
	}
	throw new Error("Not a ZIP archive: it has no end of central directory");
}

/** One entry's data, from its central directory record at `at`, checked against its CRC-32. */
function entryData(bytes: Uint8Array, at: number): [string, Uint8Array] {
	const data = view(bytes);
	if (data.getUint32(at, true) !== CENTRAL) throw new Error("Broken ZIP central directory");
	const [flags, method] = [data.getUint16(at + 8, true), data.getUint16(at + 10, true)];
	const [crc, size, length] = [8, 12, 16].map((offset) => data.getUint32(at + offset + 8, true));
	const nameLength = data.getUint16(at + 28, true);
	const local = data.getUint32(at + 42, true);
	const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
	if (flags & 1) throw new Error(`${name} is encrypted`);
	if (data.getUint32(local, true) !== LOCAL) throw new Error(`Broken ZIP entry ${name}`);
	const start = local + 30 + data.getUint16(local + 26, true) + data.getUint16(local + 28, true);
	const stored = bytes.subarray(start, start + (size ?? 0));
	if (method !== 0 && method !== 8) throw new Error(`${name} uses ZIP method ${method}`);
	const content = method === 8 ? new Uint8Array(inflateRawSync(stored)) : stored.slice();
	if (content.length !== length || crc32(content) !== crc) throw new Error(`${name} is damaged`);
	return [name, content];
}

/** The files of a ZIP archive by name, without directory entries. Throws on a damaged archive. */
export function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
	const data = view(bytes);
	const end = endRecord(data);
	let at = data.getUint32(end + 16, true);
	const files = new Map<string, Uint8Array>();
	for (let index = 0; index < data.getUint16(end + 10, true); index++) {
		const [name, content] = entryData(bytes, at);
		if (files.has(name)) throw new Error(`The ZIP archive holds ${name} twice`);
		if (!name.endsWith("/")) files.set(name, content);
		at += 46 + [28, 30, 32].reduce((sum, offset) => sum + data.getUint16(at + offset, true), 0);
	}
	return files;
}

/** The fields an entry's local header and central record share, from "version needed" to the extra field's length. */
function shared(name: Uint8Array, content: Uint8Array, packed: Uint8Array): Uint8Array {
	const fields = new Uint8Array(26);
	const data = view(fields);
	data.setUint16(0, 20, true);
	data.setUint16(2, UTF8, true);
	data.setUint16(4, packed === content ? 0 : 8, true);
	data.setUint16(8, DOS_DATE, true);
	data.setUint32(10, crc32(content), true);
	data.setUint32(14, packed.length, true);
	data.setUint32(18, content.length, true);
	data.setUint16(22, name.length, true);
	return fields;
}

function u32(value: number): Uint8Array {
	const bytes = new Uint8Array(4);
	view(bytes).setUint32(0, value, true);
	return bytes;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** A ZIP archive of `files`, in the order given, each deflated but those `stored` names, text as UTF-8. */
export function zip(
	files: readonly (readonly [string, Uint8Array | string])[],
	stored: readonly string[] = [],
): Uint8Array {
	const locals: Uint8Array[] = [];
	const centrals: Uint8Array[] = [];
	let offset = 0;
	for (const [path, data] of files) {
		const name = new TextEncoder().encode(path);
		const content = typeof data === "string" ? new TextEncoder().encode(data) : data;
		const packed = stored.includes(path) ? content : new Uint8Array(deflateRawSync(content));
		const fields = shared(name, content, packed);
		const local = concat([u32(LOCAL), fields, name, packed]);
		// The comment's length, the disk, the internal and external attributes, then the offset.
		const tail = new Uint8Array(14);
		view(tail).setUint32(10, offset, true);
		centrals.push(concat([u32(CENTRAL), new Uint8Array([20, 0]), fields, tail, name]));
		locals.push(local);
		offset += local.length;
	}
	const directory = concat(centrals);
	const end = new Uint8Array(22);
	const data = view(end);
	data.setUint32(0, END, true);
	data.setUint16(8, files.length, true);
	data.setUint16(10, files.length, true);
	data.setUint32(12, directory.length, true);
	data.setUint32(16, offset, true);
	return concat([...locals, directory, end]);
}

function chunk(kind: string, data: Uint8Array): Uint8Array {
	const body = concat([new TextEncoder().encode(kind), data]);
	const length = new Uint8Array(4);
	const check = new Uint8Array(4);
	new DataView(length.buffer).setUint32(0, data.length);
	new DataView(check.buffer).setUint32(0, crc32(body));
	return concat([length, body, check]);
}

/**
 * A PNG picture `width` by `height` pixels at 96 dpi, in RGB, each pixel's colour as #RRGGBB from
 * `colour(x, y)`, counting from the top-left pixel.
 */
export function png(
	width: number,
	height: number,
	colour: (x: number, y: number) => string,
): Uint8Array {
	const header = new Uint8Array(13);
	const data = new DataView(header.buffer);
	data.setUint32(0, width);
	data.setUint32(4, height);
	header.set([8, 2, 0, 0, 0], 8);
	const density = new Uint8Array(9);
	new DataView(density.buffer).setUint32(0, 3780);
	new DataView(density.buffer).setUint32(4, 3780);
	density[8] = 1;
	const rows = new Uint8Array(height * (width * 3 + 1));
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const hex = colour(x, y).replace("#", "");
			const at = y * (width * 3 + 1) + 1 + x * 3;
			for (let channel = 0; channel < 3; channel++) {
				rows[at + channel] = Number.parseInt(hex.slice(channel * 2, channel * 2 + 2), 16);
			}
		}
	}
	return concat([
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", header),
		chunk("pHYs", density),
		chunk("IDAT", new Uint8Array(deflateSync(rows))),
		chunk("IEND", new Uint8Array()),
	]);
}
