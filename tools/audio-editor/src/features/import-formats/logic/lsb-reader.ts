/** Reads a packet bit by bit as Vorbis packs it: from the lowest bit of each byte up. */
export interface LsbReader {
	bit(): number;
	/** The next `count` bits, up to 32, the first read the lowest. */
	bits(count: number): number;
	/** Whether a read went past the end of the packet; such bits read as 0. */
	readonly ended: boolean;
}

/** A reader of `bytes` from the first bit. */
export function lsbReader(bytes: Uint8Array): LsbReader {
	let position = 0;
	const bit = () => {
		const byte = bytes[position >> 3] ?? 0;
		const value = (byte >> (position & 7)) & 1;
		position++;
		return value;
	};
	return {
		bit,
		bits: (count) => {
			let value = 0;
			for (let i = 0; i < count; i++) value += bit() * 2 ** i;
			return value;
		},
		get ended() {
			return position > bytes.length * 8;
		},
	};
}
