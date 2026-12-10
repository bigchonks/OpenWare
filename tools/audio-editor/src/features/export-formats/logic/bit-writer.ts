/** Writes values of up to 32 bits each, most significant bit first, into a growing byte array. */
export interface BitWriter {
	/** Writes the lowest `bits` bits of the unsigned `value`. */
	write(value: number, bits: number): void;
	/** Writes `value` as a two's complement number of `bits` bits. */
	writeSigned(value: number, bits: number): void;
	/** Writes `zeros` zero bits and then a one. */
	unary(zeros: number): void;
	/** Fills the current byte with zero bits. */
	align(): void;
	/** The whole bytes written so far. */
	bytes(): Uint8Array;
}

class Writer implements BitWriter {
	private buffer: Uint8Array;
	private length = 0;
	/** The bits of the byte being filled, and how many of its bits are used. */
	private current = 0;
	private used = 0;

	constructor(capacity: number) {
		this.buffer = new Uint8Array(Math.max(16, capacity));
	}

	write(value: number, bits: number): void {
		let left = bits;
		while (left > 0) {
			const take = Math.min(8 - this.used, left);
			const chunk = Math.floor(value / 2 ** (left - take)) % 2 ** take;
			this.current = (this.current << take) | chunk;
			this.used += take;
			left -= take;
			if (this.used === 8) this.flushByte();
		}
	}

	writeSigned(value: number, bits: number): void {
		this.write(value < 0 ? value + 2 ** bits : value, bits);
	}

	unary(zeros: number): void {
		for (let left = zeros; left > 0; left -= 24) this.write(0, Math.min(24, left));
		this.write(1, 1);
	}

	align(): void {
		if (this.used > 0) this.write(0, 8 - this.used);
	}

	bytes(): Uint8Array {
		return this.buffer.slice(0, this.length);
	}

	private flushByte(): void {
		if (this.length === this.buffer.length) {
			const grown = new Uint8Array(this.buffer.length * 2);
			grown.set(this.buffer);
			this.buffer = grown;
		}
		this.buffer[this.length++] = this.current;
		this.current = 0;
		this.used = 0;
	}
}

/** A bit writer that starts with room for `capacity` bytes. */
export function bitWriter(capacity: number): BitWriter {
	return new Writer(capacity);
}
