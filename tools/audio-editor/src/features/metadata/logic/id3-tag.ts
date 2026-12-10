import { joinBytes } from "../../../shared/join-bytes.ts";

/** The ID3v2 text frame of each tag that has one; COMMENTS goes in a COMM frame and any other tag in a TXXX frame. */
const FRAME_IDS: Record<string, string> = {
	TITLE: "TIT2",
	ARTIST: "TPE1",
	ALBUM: "TALB",
	TRACKNUMBER: "TRCK",
	YEAR: "TDRC",
	GENRE: "TCON",
};
/** The text encoding byte for UTF-8. */
const UTF8 = 3;

/** `size` as ID3v2.4 writes sizes: 28 bits in four bytes of 7 bits each. */
function synchsafe(size: number): number[] {
	return [21, 14, 7, 0].map((shift) => (size >>> shift) & 0x7f);
}

/** A frame: its id, size and flags, then its body. */
function frame(id: string, body: Uint8Array): Uint8Array {
	const head = new Uint8Array(10);
	head.set(new TextEncoder().encode(id), 0);
	head.set(synchsafe(body.length), 4);
	return joinBytes([head, body]);
}

/** The frame of one tag: a text frame, a comment in English, or a user text frame named after the tag. */
function tagFrame(name: string, value: string): Uint8Array {
	const encoder = new TextEncoder();
	const id = FRAME_IDS[name];
	if (id !== undefined) return frame(id, joinBytes([Uint8Array.of(UTF8), encoder.encode(value)]));
	if (name === "COMMENTS") return frame("COMM", encoder.encode(`\x03eng\0${value}`));
	return frame("TXXX", joinBytes([Uint8Array.of(UTF8), encoder.encode(`${name}\0${value}`)]));
}

/** The tags as an ID3v2.4 tag in UTF-8, leaving out those without a value; empty without any. */
export function id3Tag(tags: readonly (readonly [string, string])[]): Uint8Array {
	const frames = tags.flatMap(([name, value]) => (value === "" ? [] : [tagFrame(name, value)]));
	if (frames.length === 0) return new Uint8Array();
	const body = joinBytes(frames);
	const head = Uint8Array.of(0x49, 0x44, 0x33, 4, 0, 0, ...synchsafe(body.length));
	return joinBytes([head, body]);
}
