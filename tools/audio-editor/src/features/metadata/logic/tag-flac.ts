import { joinBytes } from "../../../shared/join-bytes.ts";
import { commentBlock } from "./comment-block.ts";

/** A FLAC metadata block: its type and body. */
interface Block {
	type: number;
	body: Uint8Array;
}

/** The type of the VORBIS_COMMENT block. */
const VORBIS_COMMENT = 4;
/** The vendor the comment block names. */
const VENDOR = new TextEncoder().encode("Openware Audio Editor");

/** The metadata blocks after the fLaC marker, and where the audio frames start. */
function metadataBlocks(bytes: Uint8Array): { blocks: Block[]; end: number } {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const blocks: Block[] = [];
	let at = 4;
	let last = false;
	while (!last && at + 4 <= bytes.length) {
		const header = view.getUint32(at);
		const size = header & 0xffffff;
		last = header >>> 31 === 1;
		blocks.push({ type: (header >>> 24) & 0x7f, body: bytes.subarray(at + 4, at + 4 + size) });
		at += 4 + size;
	}
	return { blocks, end: at };
}

/** A block with its header, marked as the last when `last`. */
function blockBytes(block: Block, last: boolean): Uint8Array {
	const header = new Uint8Array(4);
	new DataView(header.buffer).setUint32(0, block.body.length);
	header[0] = (last ? 0x80 : 0) | block.type;
	return joinBytes([header, block.body]);
}

/** The FLAC file with `comments` in its VORBIS_COMMENT block, right after STREAMINFO, in place of any it had. */
export function tagFlac(bytes: Uint8Array, comments: readonly string[]): Uint8Array {
	const { blocks, end } = metadataBlocks(bytes);
	const [streamInfo, ...others] = blocks.filter((block) => block.type !== VORBIS_COMMENT);
	const comment = { type: VORBIS_COMMENT, body: commentBlock(VENDOR, comments) };
	const ordered = [...(streamInfo ? [streamInfo] : []), comment, ...others];
	const written = ordered.map((block, i) => blockBytes(block, i === ordered.length - 1));
	return joinBytes([bytes.subarray(0, 4), ...written, bytes.subarray(end)]);
}
