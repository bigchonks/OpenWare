import { crc32 } from "node:zlib";
import type { HeadlessFile } from "../../packages/tool-sdk/src/headless/index.ts";
import { unzip, zip } from "./office/binary.ts";
import type { Random } from "./seed.ts";

// Damaged copies of a file, for the damaged-file tests (damaged.ts). A copy comes from the file's
// bytes and the values given and from nothing else, so the same seed makes the same copies.
//
// Bytes changed at random are mostly refused at a reader's first check. So the damage follows the
// file's format where it knows it: it changes the lengths and counts a reader trusts, puts the
// checksums right again so that the reader goes on, and works inside the parts of ZIP-based files.

/** One damaged copy of a file, and what was done to it, for a failure message. */
export interface Damage {
	readonly how: string;
	readonly bytes: Uint8Array;
}

/** Does one kind of damage. Gives nothing when the file has nothing of the kind to damage. */
type Maker = (bytes: Uint8Array, values: Random) => Damage | undefined;

const latin1 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("latin1");
/** Text read with `latin1`, as the bytes it was read from. */
const fromLatin1 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, "latin1"));
const view = (bytes: Uint8Array): DataView =>
	new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** One of `items`, or nothing when there are none. */
function some<T>(items: readonly T[], values: Random): T | undefined {
	return items.length === 0 ? undefined : values.pick(items);
}

/** One of `items`, each group of the same name as likely as any other, however many it holds. */
function ofGroup<T>(items: readonly T[], group: (item: T) => string, values: Random) {
	const chosen = some([...new Set(items.map(group))], values);
	return some(
		items.filter((item) => group(item) === chosen),
		values,
	);
}

function shown(text: string): string {
	return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

// Damage to any bytes

/** A place in the bytes, half of the time near the start, where most formats keep their headers. */
function place(bytes: Uint8Array, values: Random): number {
	const near = values.next() < 0.5 ? Math.min(512, bytes.length) : bytes.length;
	return values.int(0, near - 1);
}

const cutShort: Maker = (bytes, values) => {
	const last = Math.max(0, bytes.length - 16);
	const length = values.next() < 0.2 ? values.int(last, bytes.length - 1) : place(bytes, values);
	return { how: `cut to its first ${length} bytes`, bytes: bytes.slice(0, length) };
};

const bytesChanged: Maker = (bytes, values) => {
	const copy = bytes.slice();
	const places = Array.from({ length: values.int(1, 24) }, () => place(bytes, values));
	for (const at of places) copy[at] = values.int(0, 255);
	const sealed = values.next() < 0.5 ? withChecksums(copy) : copy;
	return { how: `${places.length} bytes changed, the first at ${places[0]}`, bytes: sealed };
};

function range(bytes: Uint8Array, values: Random): [number, number] {
	const start = place(bytes, values);
	return [start, Math.min(bytes.length, start + values.int(1, Math.min(4096, bytes.length)))];
}

const rangeZeroed: Maker = (bytes, values) => {
	const [start, end] = range(bytes, values);
	return { how: `bytes ${start} to ${end} zeroed`, bytes: bytes.slice().fill(0, start, end) };
};

const rangeMoved: Maker = (bytes, values) => {
	const [start, end] = range(bytes, values);
	const twice = values.next() < 0.5;
	const parts = [bytes.subarray(0, twice ? end : start), bytes.subarray(twice ? start : end)];
	const how = `bytes ${start} to ${end} ${twice ? "repeated" : "removed"}`;
	return { how, bytes: new Uint8Array(Buffer.concat(parts)) };
};

// Lengths, counts and sizes in binary formats

interface Field {
	readonly name: string;
	readonly at: number;
	/** Its width in bytes. */
	readonly width: number;
	readonly little?: boolean;
}

/** The fields of something, by name, each with its offset and its width in bytes. */
type Inner = Readonly<Record<string, readonly [offset: number, width: number]>>;

function inner(parts: Inner, at: number, little: boolean): Field[] {
	return Object.entries(parts).map(([name, [offset, width]]) => {
		return { name, at: at + offset, width, little };
	});
}

/** What a chunk or box of each name holds, from the start of its data. */
const CHUNKS: Readonly<Record<string, Inner>> = {
	"fmt ": {
		format: [0, 2],
		channels: [2, 2],
		"sample rate": [4, 4],
		"block size": [12, 2],
		bits: [14, 2],
	},
	COMM: { channels: [0, 2], frames: [2, 4], bits: [6, 2], "sample rate": [8, 2] },
	SSND: { offset: [0, 4] },
	MThd: { format: [0, 2], tracks: [2, 2], division: [4, 2] },
	IHDR: { width: [0, 4], height: [4, 4], bits: [8, 1], "colour type": [9, 1] },
	mvhd: { "time scale": [12, 4] },
	mdhd: { "time scale": [12, 4], duration: [16, 4] },
	tkhd: { width: [76, 4], height: [80, 4] },
	stsd: { count: [4, 4] },
	stts: { count: [4, 4] },
	stsc: { count: [4, 4] },
	stco: { count: [4, 4] },
	stsz: { "sample size": [4, 4], count: [8, 4] },
};

/** How a format lays out its chunks: where each keeps its name and size, and what follows its data. */
interface Layout {
	readonly start: number;
	readonly nameAt: number;
	readonly sizeAt: number;
	readonly after?: number;
	readonly little?: boolean;
	readonly even?: boolean;
}

const PNG: Layout = { start: 8, nameAt: 4, sizeAt: 0, after: 4 };

interface Chunk {
	readonly name: string;
	readonly at: number;
	readonly size: number;
}

/** The chunks of `bytes`, up to the first whose size runs past the end. */
function chunks(bytes: Uint8Array, layout: Layout): Chunk[] {
	const found: Chunk[] = [];
	let at = layout.start;
	while (at + 8 <= bytes.length) {
		const size = view(bytes).getUint32(at + layout.sizeAt, layout.little);
		const name = latin1(bytes.subarray(at + layout.nameAt, at + layout.nameAt + 4));
		found.push({ name, at, size });
		at += 8 + size + (layout.after ?? 0) + (layout.even && size % 2 === 1 ? 1 : 0);
	}
	return found;
}

function chunkFields(bytes: Uint8Array, layout: Layout): Field[] {
	const little = layout.little ?? false;
	return chunks(bytes, layout).flatMap(({ name, at }) => [
		{ name: `${name} size`, at: at + layout.sizeAt, width: 4, little },
		...inner(CHUNKS[name] ?? {}, at + 8, little).map((f) => ({ ...f, name: `${name} ${f.name}` })),
	]);
}

const BOXES = new Set(["moov", "trak", "mdia", "minf", "stbl", "dinf", "edts"]);

/** The fields of an MP4 file's boxes, between `start` and `end`. */
function boxFields(bytes: Uint8Array, start = 0, end = bytes.length): Field[] {
	const found: Field[] = [];
	let at = start;
	while (at + 8 <= end) {
		const size = view(bytes).getUint32(at);
		const name = latin1(bytes.subarray(at + 4, at + 8));
		found.push({ name: `${name} size`, at, width: 4 });
		for (const field of inner(CHUNKS[name] ?? {}, at + 8, false)) {
			found.push({ ...field, name: `${name} ${field.name}` });
		}
		if (BOXES.has(name)) found.push(...boxFields(bytes, at + 8, at + size));
		if (size < 8) break;
		at += size;
	}
	return found;
}

function jpegFields(bytes: Uint8Array): Field[] {
	const found: Field[] = [];
	let at = 2;
	while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
		const marker = bytes[at + 1] ?? 0;
		found.push({ name: `segment ${marker.toString(16)} size`, at: at + 2, width: 2 });
		if (marker >= 0xc0 && marker <= 0xc2) {
			found.push(...inner({ height: [1, 2], width: [3, 2], components: [5, 1] }, at + 4, false));
		}
		at += 2 + view(bytes).getUint16(at + 2);
	}
	return found;
}

function flacFields(bytes: Uint8Array): Field[] {
	const stream: Inner = {
		"smallest block": [0, 2],
		"largest block": [2, 2],
		"largest frame": [7, 3],
		"sample rate and channels": [10, 4],
		samples: [14, 4],
	};
	const found = inner(stream, 8, false);
	let at = 4;
	for (let last = false; !last && at + 4 <= bytes.length; ) {
		const head = view(bytes).getUint32(at);
		last = head >>> 31 === 1;
		found.push({ name: `block ${(head >>> 24) & 0x7f} size`, at: at + 1, width: 3 });
		if (((head >>> 24) & 0x7f) === 4) {
			found.push({ name: "comment length", at: at + 4, width: 4, little: true });
		}
		at += 4 + (head & 0xffffff);
	}
	return found;
}

interface Page {
	readonly at: number;
	readonly body: number;
	readonly end: number;
}

/** The pages of an Ogg file, up to the first that is not one. */
function pages(bytes: Uint8Array): Page[] {
	const found: Page[] = [];
	let at = 0;
	while (at + 27 <= bytes.length && latin1(bytes.subarray(at, at + 4)) === "OggS") {
		const body = at + 27 + (bytes[at + 26] ?? 0);
		const end = bytes.subarray(at + 27, body).reduce((sum, size) => sum + size, body);
		if (end > bytes.length) break;
		found.push({ at, body, end });
		at = end;
	}
	return found;
}

/** The fields at the start of an Ogg Opus or Ogg Vorbis file's first two packets. */
const OPUS: Inner = {
	channels: [9, 1],
	"samples to skip": [10, 2],
	"sample rate": [12, 4],
	mapping: [18, 1],
};
const VORBIS: Inner = { channels: [11, 1], "sample rate": [12, 4], "block sizes": [28, 1] };

function oggFields(bytes: Uint8Array): Field[] {
	const found = pages(bytes);
	const [first, second] = found;
	const opus = latin1(bytes.subarray(first?.body, (first?.body ?? 0) + 8)) === "OpusHead";
	const comment: Inner = { "comment length": [opus ? 8 : 7, 4] };
	return [
		...inner(opus ? OPUS : VORBIS, first?.body ?? 0, true),
		...(second === undefined ? [] : inner(comment, second.body, true)),
		...found.flatMap(({ at }) => [
			{ name: "page position", at: at + 6, width: 8, little: true },
			{ name: "page segments", at: at + 26, width: 1 },
			{ name: "page segment size", at: at + 27, width: 1 },
		]),
	];
}

/** Where `mark` starts in the bytes, each time it does. */
function marks(bytes: Uint8Array, mark: string): number[] {
	const text = latin1(bytes);
	const found: number[] = [];
	for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, at + 1)) found.push(at);
	return found;
}

const ZIP_ENTRY: Inner = {
	method: [8, 2],
	"packed size": [18, 4],
	size: [22, 4],
	"name length": [26, 2],
};
const ZIP_LISTED: Inner = {
	flags: [8, 2],
	method: [10, 2],
	"listed packed size": [20, 4],
	"listed size": [24, 4],
	"name length": [28, 2],
	"entry position": [42, 4],
};
const ZIP_END: Inner = {
	entries: [8, 2],
	"entries on this disk": [10, 2],
	"list size": [12, 4],
	"list position": [16, 4],
};

function zipFields(bytes: Uint8Array): Field[] {
	const each = (mark: string, parts: Inner) =>
		marks(bytes, mark).flatMap((at) => inner(parts, at, true));
	return [
		...each("PK\x03\x04", ZIP_ENTRY),
		...each("PK\x01\x02", ZIP_LISTED),
		...each("PK\x05\x06", ZIP_END),
	];
}

/** The fields of a compound file, which a document locked with a password is: what its header
 * says, and the table that chains its sectors, where a wrong entry makes a chain without an end. */
function compoundFields(bytes: Uint8Array): Field[] {
	const table = 512 * (view(bytes).getUint32(76, true) + 1);
	const names = ["sectors of the table", "first folder", "smallest size", "small sectors"];
	return [
		...[44, 48, 56, 60].map((at, i) => ({ name: names[i] ?? "", at, width: 4, little: true })),
		...Array.from({ length: 64 }, (_, i) => {
			return { name: "next sector", at: table + i * 4, width: 4, little: true };
		}),
	];
}

/** An MP3 file's fields: how many frames and bytes its first frame says there are. */
function mp3Fields(bytes: Uint8Array): Field[] {
	return [...marks(bytes, "Xing"), ...marks(bytes, "Info")].flatMap((at) =>
		inner({ frames: [8, 4], bytes: [12, 4] }, at, false),
	);
}

const FIELDS: Readonly<Record<string, (bytes: Uint8Array) => Field[]>> = {
	wav: (bytes) => [
		{ name: "file size", at: 4, width: 4, little: true },
		...chunkFields(bytes, { start: 12, nameAt: 0, sizeAt: 4, little: true, even: true }),
	],
	aiff: (bytes) => [
		{ name: "file size", at: 4, width: 4 },
		...chunkFields(bytes, { start: 12, nameAt: 0, sizeAt: 4, even: true }),
	],
	midi: (bytes) => chunkFields(bytes, { start: 0, nameAt: 0, sizeAt: 4 }),
	png: (bytes) => chunkFields(bytes, PNG),
	mp4: boxFields,
	jpeg: jpegFields,
	flac: flacFields,
	ogg: oggFields,
	mp3: mp3Fields,
	zip: zipFields,
	compound: compoundFields,
};

/** The checksum of an Ogg page. */
function oggChecksum(page: Uint8Array): number {
	let sum = 0;
	for (const byte of page) {
		sum ^= byte << 24;
		for (let bit = 0; bit < 8; bit++) sum = (sum << 1) ^ (sum < 0 ? 0x04c11db7 : 0);
	}
	return sum >>> 0;
}

/** `bytes` with the checksums of a PNG's chunks or an Ogg file's pages put right, in place. */
export function withChecksums(bytes: Uint8Array): Uint8Array {
	const format = formatOf(bytes);
	if (format === "png") {
		for (const { at, size } of chunks(bytes, PNG)) {
			const end = at + 8 + size;
			if (end + 4 <= bytes.length) view(bytes).setUint32(end, crc32(bytes.subarray(at + 4, end)));
		}
	}
	for (const { at, end } of format === "ogg" ? pages(bytes) : []) {
		view(bytes).setUint32(at + 22, 0);
		view(bytes).setUint32(at + 22, oggChecksum(bytes.subarray(at, end)), true);
	}
	return bytes;
}

const fieldChanged: Maker = (bytes, values) => {
	const all = FIELDS[formatOf(bytes)]?.(bytes) ?? [];
	const inside = all.filter(({ at, width }) => at + width <= bytes.length);
	const field = ofGroup(inside, ({ name }) => name, values);
	if (field === undefined) return undefined;
	const most = 256 ** field.width;
	const value = values.pick([0, 1, most / 2 - 1, most / 2, most - 1, most - 16]);
	const copy = bytes.slice();
	for (let i = 0; i < field.width; i++) {
		const at = field.little ? field.at + i : field.at + field.width - 1 - i;
		copy[at] = Math.floor(value / 256 ** i) % 256;
	}
	return { how: `${field.name} at ${field.at} set to ${value}`, bytes: withChecksums(copy) };
};

// Text

/** Numbers no careful program writes: far too large or small, not a number, and nothing. */
const NUMBERS = ["-1", "0", "999999999", "-999999999", "99999999999999999999", "1e308", "NaN", ""];

/** `text` with the part `match` found replaced by `by`. */
function replaced(text: string, match: RegExpExecArray, by: string): string {
	return text.slice(0, match.index) + by + text.slice(match.index + match[0].length);
}

const numberChanged: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const number = some([...text.matchAll(/-?\d+(?:\.\d+)?/g)], values);
	if (number === undefined) return undefined;
	const by = values.pick(NUMBERS);
	const how = `${number[0]} at ${number.index} changed to "${by}"`;
	return { how, bytes: fromLatin1(replaced(text, number, by)) };
};

const encodingChanged: Maker = (bytes, values) => {
	const text = Buffer.from(bytes).toString("utf8");
	const at = values.int(0, bytes.length);
	const put = (...added: number[]) =>
		Buffer.concat([bytes.subarray(0, at), Buffer.from(added), bytes.subarray(at)]);
	const ways: (readonly [string, () => Buffer])[] = [
		["as UTF-16", () => Buffer.from(`\uFEFF${text}`, "utf16le")],
		["as big-endian UTF-16", () => Buffer.from(`\uFEFF${text}`, "utf16le").swap16()],
		["as UTF-16 without its mark", () => Buffer.from(text, "utf16le")],
		[
			"cut inside a UTF-16 character",
			() => Buffer.from(`\uFEFF${text}`, "utf16le").subarray(0, -1),
		],
		[`bytes that are no UTF-8 at ${at}`, () => put(0xff, 0xc3, 0x28, 0xed, 0xa0, 0x80)],
		[`zero bytes at ${at}`, () => put(0, 0, 0)],
		["only a byte order mark", () => Buffer.from([0xef, 0xbb, 0xbf])],
	];
	const [how, make] = values.pick(ways);
	return { how, bytes: new Uint8Array(make()) };
};

const manyTimes: Maker = (bytes, values) => {
	const start = values.int(0, bytes.length - 1);
	const piece = bytes.subarray(start, start + values.int(1, 40));
	const times = values.pick([1000, 20_000]);
	const end = start + piece.length;
	const parts = [bytes.subarray(0, start), ...Array(times).fill(piece), bytes.subarray(end)];
	const how = `bytes ${start} to ${end} repeated ${times} times`;
	return { how, bytes: new Uint8Array(Buffer.concat(parts)) };
};

/** How deep nested damage goes: past what a careful reader needs, and past what a recursive one can. */
const DEPTHS = [300, 10_000];

/** The brackets of a format that nests with brackets. */
const BRACKETS: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
	rtf: [["{", "}"]],
	pdf: [
		["[", "]"],
		["<</A ", ">>"],
	],
};

const bracketsNested: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const number = some([...text.matchAll(/-?\d+(?:\.\d+)?/g)], values);
	const [open, close] = values.pick(BRACKETS[formatOf(bytes)] ?? [["(", ")"]]);
	if (number === undefined) return undefined;
	const depth = values.pick(DEPTHS);
	const nested = open.repeat(depth) + number[0] + close.repeat(depth);
	const how = `${number[0]} at ${number.index} put inside ${depth} ${open.trim()}`;
	return { how, bytes: fromLatin1(replaced(text, number, nested)) };
};

// Markup: XML, SVG and HTML

const attributeChanged: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const all = [...text.matchAll(/(?!version)\b([\w:.-]+)="-?\d+(?:\.\d+)?[a-z%]*"/g)];
	const chosen = ofGroup(all, (match) => match[1] ?? "", values);
	if (chosen === undefined) return undefined;
	const [found, name] = chosen;
	const by = values.pick(NUMBERS);
	if (values.next() < 0.5) {
		const how = `${found} at ${chosen.index} changed to "${by}"`;
		return { how, bytes: fromLatin1(replaced(text, chosen, `${name}="${by}"`)) };
	}
	const every = all.filter((match) => match[1] === name).map(([attribute]) => attribute);
	const changed = [...new Set(every)].reduce(
		(done, attribute) => done.replaceAll(` ${attribute}`, ` ${name}="${by}"`),
		text,
	);
	return { how: `every numeric ${name} changed to "${by}"`, bytes: fromLatin1(changed) };
};

const elementsNested: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const all = [...text.matchAll(/<([A-Za-z][\w:.-]*)(?:\s[^<>]*)?(?<!\/)>/g)];
	const chosen = ofGroup(all, (match) => match[1] ?? "", values);
	if (chosen === undefined) return undefined;
	const [open, name] = chosen;
	const end = text.indexOf(`</${name}>`, chosen.index);
	if (end < 0) return undefined;
	const depth = values.pick(DEPTHS);
	const start = chosen.index;
	const nested = [text.slice(0, start), open.repeat(depth), text.slice(start, end)];
	const bytesOut = fromLatin1([...nested, `</${name}>`.repeat(depth), text.slice(end)].join(""));
	return { how: `<${name}> at ${start} nested ${depth} deep`, bytes: bytesOut };
};

const textChanged: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const all = [...text.matchAll(/>([^<>\s][^<>]*)</g)];
	const chosen = some(all, values);
	if (chosen === undefined) return undefined;
	const by = values.pick(["", "-999999999", "NaN", "&#0;", "&undefined;", "]]>"]);
	const how = `the text "${shown(chosen[1] ?? "")}" at ${chosen.index} changed to "${by}"`;
	return { how, bytes: fromLatin1(replaced(text, chosen, `>${by}<`)) };
};

// PDF

const REFERENCE = /(\d+) 0 R\b/g;
const OBJECT = /(\d+) 0 obj\b/g;

const referenceChanged: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const reference = some([...text.matchAll(REFERENCE)], values);
	if (reference === undefined) return undefined;
	const objects = [...text.matchAll(OBJECT)];
	const own = objects.filter((object) => object.index < reference.index).at(-1)?.[1] ?? "0";
	// To the object it is in, which makes a loop, to any other object, or to none.
	const to = values.pick([own, own, values.pick(objects)[1], "99999"]);
	const how = `the reference ${reference[0]} at ${reference.index}, in object ${own}, changed to ${to} 0 R`;
	return { how, bytes: fromLatin1(replaced(text, reference, `${to} 0 R`)) };
};

const objectMissing: Maker = (bytes, values) => {
	const text = latin1(bytes);
	const object = some([...text.matchAll(OBJECT)], values);
	if (object === undefined) return undefined;
	const how = `object ${object[1]} missing`;
	return { how, bytes: fromLatin1(replaced(text, object, "99999 0 obj")) };
};

// ZIP-based files

/** `bytes`, a ZIP-based file, with the part at `path` as `change` makes it, or without it when that gives nothing. */
export function withPart(
	bytes: Uint8Array,
	path: string,
	change: (part: Uint8Array) => Uint8Array | string | undefined,
): Uint8Array {
	const parts = unzip(bytes);
	const part = parts.get(path);
	if (part === undefined) throw new Error(`The file has no part ${path}`);
	const changed = change(part);
	if (changed === undefined) parts.delete(path);
	else parts.set(path, typeof changed === "string" ? new TextEncoder().encode(changed) : changed);
	return zip([...parts]);
}

/** One of the parts named by `paths`, each kind of part as likely as any other: a deck has a
 * dozen layouts and one presentation. */
function partOf(paths: readonly string[], values: Random): string | undefined {
	return ofGroup(paths, (path) => path.replace(/\d+/g, ""), values);
}

const insidePart: Maker = (bytes, values) => {
	const parts = unzip(bytes);
	const path = partOf([...parts.keys()], values);
	const part = parts.get(path ?? "");
	if (path === undefined || part === undefined || part.length === 0) return undefined;
	const damage = values.pick(makersOf(part))(part, values);
	if (damage === undefined) return undefined;
	return { how: `${path}: ${damage.how}`, bytes: withPart(bytes, path, () => damage.bytes) };
};

const partMissing: Maker = (bytes, values) => {
	const path = partOf([...unzip(bytes).keys()], values);
	if (path === undefined) return undefined;
	return { how: `${path} missing`, bytes: withPart(bytes, path, () => undefined) };
};

const relationshipChanged: Maker = (bytes, values) => {
	const parts = unzip(bytes);
	const path = partOf(
		[...parts.keys()].filter((name) => name.endsWith(".rels")),
		values,
	);
	if (path === undefined) return undefined;
	const text = latin1(parts.get(path) ?? new Uint8Array());
	const target = some([...text.matchAll(/Target="([^"]*)"/g)], values);
	if (target === undefined) return undefined;
	// To the part the relationship is of, to any other part, or to none.
	const own = `/${path.replace("_rels/", "").replace(/\.rels$/, "")}`;
	const to = values.pick([own, own, `/${values.pick([...parts.keys()])}`, "nowhere.xml", ""]);
	const how = `${path}: ${target[0]} changed to "${to}"`;
	const changed = replaced(text, target, `Target="${to}"`);
	return { how, bytes: withPart(bytes, path, () => fromLatin1(changed)) };
};

// Which damage each format gets

/** What the bytes of each format start with. */
const STARTS: Readonly<Record<string, string>> = {
	zip: "PK\x03\x04",
	pdf: "%PDF",
	wav: "RIFF",
	aiff: "FORM",
	midi: "MThd",
	png: "\x89PNG",
	jpeg: "\xff\xd8",
	flac: "fLaC",
	ogg: "OggS",
	mp3: "ID3",
	compound: "\xd0\xcf\x11\xe0",
	rtf: "{\\rtf",
};

function formatOf(bytes: Uint8Array): string {
	const start = latin1(bytes.subarray(0, 512));
	const known = Object.keys(STARTS).find((format) => start.startsWith(STARTS[format] ?? ""));
	if (known !== undefined) return known;
	if (start.slice(4, 8) === "ftyp") return "mp4";
	if (/^\xff[\xe0-\xff]/.test(start)) return "mp3";
	if (/^(?:\xef\xbb\xbf)?\s*<[!?A-Za-z]/.test(start)) return "markup";
	return /^[\t\n\r\x20-\x7e\x80-\xff]*$/.test(start) ? "text" : "other";
}

const times = (count: number, maker: Maker): Maker[] => Array(count).fill(maker);
const ANY = [cutShort, bytesChanged, rangeZeroed, rangeMoved];
const TEXT = [cutShort, bytesChanged, manyTimes, ...times(2, encodingChanged)];
const BINARY = [...ANY, bytesChanged, ...times(5, fieldChanged)];

/** The damage each format gets, what finds the most listed more than once. */
const MAKERS: Readonly<Record<string, readonly Maker[]>> = {
	zip: [
		cutShort,
		bytesChanged,
		fieldChanged,
		partMissing,
		...times(2, relationshipChanged),
		...times(8, insidePart),
	],
	pdf: [
		...ANY,
		objectMissing,
		bracketsNested,
		...times(4, numberChanged),
		...times(3, referenceChanged),
	],
	markup: [...TEXT, textChanged, ...times(4, attributeChanged), ...times(2, elementsNested)],
	rtf: [...TEXT, bracketsNested, ...times(2, numberChanged)],
	text: [...TEXT, ...times(2, numberChanged)],
	other: ANY,
};

function makersOf(bytes: Uint8Array): readonly Maker[] {
	return MAKERS[formatOf(bytes)] ?? BINARY;
}

/**
 * `count` damaged copies of `file`, the same ones for the same values: an empty file, the content
 * of `other`, a file of another type, under this name, then the kinds of damage its format gets,
 * in turn.
 */
export function damaged(
	file: HeadlessFile,
	other: HeadlessFile,
	values: Random,
	count: number,
): Damage[] {
	const made: Damage[] = [
		{ how: "empty", bytes: new Uint8Array() },
		{ how: `holding ${other.name} instead`, bytes: other.bytes },
	];
	const same = Buffer.from(file.bytes);
	let next: Maker[] = [];
	while (made.length < count) {
		if (next.length === 0) next = values.shuffle(makersOf(file.bytes));
		const damage = next.pop()?.(file.bytes, values);
		const known = made.some((one) => one.how === damage?.how);
		if (damage !== undefined && !known && !same.equals(damage.bytes)) made.push(damage);
	}
	return made.slice(0, count);
}
