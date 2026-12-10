/** Where a chunk's data starts and how many of its bytes the file holds. */
export type ChunkSpan = [start: number, length: number];

const tag = (view: DataView, at: number) =>
	new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at, 4));

/**
 * The chunks of a RIFF or AIFF file by id, after the 12 bytes of its form header: each id and size
 * in `littleEndian` order or not, padded to an even length.
 */
export function iffChunks(view: DataView, littleEndian: boolean): Map<string, ChunkSpan> {
	const found = new Map<string, ChunkSpan>();
	for (let at = 12; at + 8 <= view.byteLength; ) {
		const size = view.getUint32(at + 4, littleEndian);
		found.set(tag(view, at), [at + 8, Math.min(size, view.byteLength - at - 8)]);
		at += 8 + size + (size % 2);
	}
	return found;
}
