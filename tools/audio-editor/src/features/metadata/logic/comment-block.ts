import { joinBytes } from "../../../shared/join-bytes.ts";

/** A 32-bit little-endian length. */
function length(count: number): Uint8Array {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setUint32(0, count, true);
	return bytes;
}

/** The text with its length before it, as a Vorbis comment block holds each string. */
function counted(text: Uint8Array): Uint8Array {
	return joinBytes([length(text.length), text]);
}

/** A Vorbis comment block, as FLAC, Ogg Vorbis and Opus hold it: the vendor, then each comment in UTF-8. */
export function commentBlock(vendor: Uint8Array, comments: readonly string[]): Uint8Array {
	const encoder = new TextEncoder();
	const strings = comments.map((comment) => counted(encoder.encode(comment)));
	return joinBytes([counted(vendor), length(comments.length), ...strings]);
}
