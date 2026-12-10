/** Reads a byte array bit by bit, the highest bit of each byte first, as FLAC and MP3 store their fields. */
export interface BitReader {
	/** The next bit. */
	bit(): number;
	/** The next `count` bits, up to 52, as an unsigned number. */
	bits(count: number): number;
	/** The next `count` bits as a two's complement signed number. */
	signed(count: number): number;
	/** The number of 0 bits before the next 1, which is read too. */
	unary(): number;
	/** Skips to the start of the next byte, unless at one already. */
	alignToByte(): void;
	/** The bits read so far, counted from the start of the bytes. */
	position: number;
}

/** A reader of `bytes` from byte `start`; past the end, every bit reads as 0. */
export function bitReader(bytes: Uint8Array, start = 0): BitReader {
	let position = start * 8;
	const bit = () => {
		const byte = bytes[position >> 3] ?? 0;
		const value = (byte >> (7 - (position & 7))) & 1;
		position++;
		return value;
	};
	const bits = (count: number) => {
		let value = 0;
		for (let i = 0; i < count; i++) value = value * 2 + bit();
		return value;
	};
	return {
		bit,
		bits,
		signed: (count) => {
			const value = bits(count);
			return value >= 2 ** (count - 1) ? value - 2 ** count : value;
		},
		unary: () => {
			let zeros = 0;
			while (bit() === 0 && position < bytes.length * 8) zeros++;
			return zeros;
		},
		alignToByte: () => {
			position = Math.ceil(position / 8) * 8;
		},
		get position() {
			return position;
		},
		set position(value: number) {
			position = value;
		},
	};
}
