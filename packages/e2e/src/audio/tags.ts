import { chunks } from "./decode.ts";

const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");

const clean = (text: string): string => text.replace(/\0+$/, "");

/** The INFO tags of a WAV file, such as IART and INAM. */
export function wavInfoTags(bytes: Uint8Array): Record<string, string> {
	const tags: Record<string, string> = {};
	for (const list of chunks(bytes, true).filter((chunk) => chunk.id === "LIST")) {
		if (latin1.decode(list.body.subarray(0, 4)) !== "INFO") continue;
		const view = new DataView(list.body.buffer, list.body.byteOffset, list.body.byteLength);
		let at = 4;
		while (at + 8 <= list.body.length) {
			const size = view.getUint32(at + 4, true);
			const id = latin1.decode(list.body.subarray(at, at + 4));
			tags[id] = clean(utf8.decode(list.body.subarray(at + 8, at + 8 + size)));
			at += 8 + size + (size % 2);
		}
	}
	return tags;
}

/** The Vorbis comments in a FLAC file, keys upper-cased, such as ARTIST. */
export function flacComments(bytes: Uint8Array): Record<string, string> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let at = 4;
	for (let last = false; !last && at + 4 <= bytes.length; ) {
		const header = view.getUint32(at);
		last = header >>> 31 === 1;
		const type = (header >>> 24) & 0x7f;
		const size = header & 0xffffff;
		if (type === 4) return vorbisComments(bytes.subarray(at + 4, at + 4 + size));
		at += 4 + size;
	}
	return {};
}

function vorbisComments(block: Uint8Array): Record<string, string> {
	const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
	let at = 4 + view.getUint32(0, true);
	const count = view.getUint32(at, true);
	at += 4;
	const comments: Record<string, string> = {};
	for (let i = 0; i < count; i++) {
		const length = view.getUint32(at, true);
		const text = utf8.decode(block.subarray(at + 4, at + 4 + length));
		const split = text.indexOf("=");
		if (split > 0) comments[text.slice(0, split).toUpperCase()] = text.slice(split + 1);
		at += 4 + length;
	}
	return comments;
}

function id3Text(body: Uint8Array): string {
	const encoding = body[0];
	const data = body.subarray(1);
	if (encoding === 1 || encoding === 2) {
		const littleEndian = encoding === 1 && data[0] === 0xff;
		const start = encoding === 1 ? 2 : 0;
		return clean(
			new TextDecoder(littleEndian || encoding === 2 ? "utf-16le" : "utf-16be").decode(
				data.subarray(start),
			),
		);
	}
	return clean((encoding === 3 ? utf8 : latin1).decode(data));
}

/** The text frames of an ID3v2.3 or v2.4 tag at the start of an MP3 file, such as TPE1 and TIT2. */
export function id3TextFrames(bytes: Uint8Array): Record<string, string> {
	if (latin1.decode(bytes.subarray(0, 3)) !== "ID3") return {};
	const version = bytes[3] as number;
	const synchsafe = (at: number) =>
		(((bytes[at] as number) & 0x7f) << 21) |
		(((bytes[at + 1] as number) & 0x7f) << 14) |
		(((bytes[at + 2] as number) & 0x7f) << 7) |
		((bytes[at + 3] as number) & 0x7f);
	const end = 10 + synchsafe(6);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const frames: Record<string, string> = {};
	let at = 10;
	while (at + 10 <= end && bytes[at] !== 0) {
		const id = latin1.decode(bytes.subarray(at, at + 4));
		const size = version >= 4 ? synchsafe(at + 4) : view.getUint32(at + 4);
		if (id.startsWith("T")) frames[id] = id3Text(bytes.subarray(at + 10, at + 10 + size));
		at += 10 + size;
	}
	return frames;
}
