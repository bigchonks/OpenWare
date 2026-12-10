import { tellFraction } from "../../../shared/tell-fraction.ts";

/**
 * The range coder of Opus (RFC 6716, section 4.1), encoding side: symbols go into the front of a
 * buffer of fixed size, raw bits into its back.
 */
export interface RangeEncoder {
	/** The buffer's size in bytes. */
	readonly size: number;
	/** Encodes the symbol that spans `low` to `high` of a total frequency `total`. */
	encode(low: number, high: number, total: number): void;
	/** encode with a total of 2^`bits`. */
	encodeBin(low: number, high: number, bits: number): void;
	/** Encodes a bit that is 1 with the probability 1/2^`logp`. */
	bitLogp(bit: boolean, logp: number): void;
	/** Encodes `symbol` with an inverse cumulative table whose total is 2^`bits`. */
	icdf(symbol: number, table: readonly number[], bits: number): void;
	/** Encodes `value`, from 0 to `total` - 1, with equal probabilities. */
	uint(value: number, total: number): void;
	/** Writes the lowest `count` bits of `value` raw, at the back of the buffer. */
	bits(value: number, count: number): void;
	/** The bits used so far, rounded up. */
	tell(): number;
	/** The bits used so far, in eighths of a bit. */
	tellFrac(): number;
	/** Flushes what is left and returns the whole buffer. */
	done(): Uint8Array;
}

const SYMBOL_BITS = 8;
const CODE_TOP = 2 ** 31;
const CODE_BOTTOM = 2 ** 23;
const CODE_SHIFT = 2 ** 23;

/** The number of bits `value` needs, 0 for 0. */
const bitLength = (value: number) => (value === 0 ? 0 : 32 - Math.clz32(value));

class Encoder implements RangeEncoder {
	readonly size: number;
	private readonly buffer: Uint8Array;
	private front = 0;
	private back = 0;
	private window = 0;
	private windowBits = 0;
	private totalBits = 33;
	private range = CODE_TOP;
	private low = 0;
	/** The byte held back until a carry can no longer change it, or -1 before the first. */
	private held = -1;
	/** How many 0xFF bytes wait behind the held byte for a carry. */
	private pending = 0;

	constructor(size: number) {
		this.size = size;
		this.buffer = new Uint8Array(size);
	}

	encode(low: number, high: number, total: number): void {
		const step = Math.floor(this.range / total);
		if (low > 0) {
			this.low += this.range - step * (total - low);
			this.range = step * (high - low);
		} else {
			this.range -= step * (total - high);
		}
		this.normalize();
	}

	encodeBin(low: number, high: number, bits: number): void {
		this.encode(low, high, 2 ** bits);
	}

	bitLogp(bit: boolean, logp: number): void {
		const step = Math.floor(this.range / 2 ** logp);
		const rest = this.range - step;
		if (bit) this.low += rest;
		this.range = bit ? step : rest;
		this.normalize();
	}

	icdf(symbol: number, table: readonly number[], bits: number): void {
		const step = Math.floor(this.range / 2 ** bits);
		const above = table[symbol] ?? 0;
		if (symbol > 0) {
			const below = table[symbol - 1] ?? 0;
			this.low += this.range - step * below;
			this.range = step * (below - above);
		} else {
			this.range -= step * above;
		}
		this.normalize();
	}

	uint(value: number, total: number): void {
		const top = total - 1;
		const topBits = bitLength(top);
		if (topBits <= SYMBOL_BITS) {
			this.encode(value, value + 1, top + 1);
			return;
		}
		const rawBits = topBits - SYMBOL_BITS;
		const high = Math.floor(value / 2 ** rawBits);
		this.encode(high, high + 1, Math.floor(top / 2 ** rawBits) + 1);
		this.bits(value % 2 ** rawBits, rawBits);
	}

	bits(value: number, count: number): void {
		if (this.windowBits + count > 32) this.flushWindow(8);
		this.window = (this.window | (value << this.windowBits)) >>> 0;
		this.windowBits += count;
		this.totalBits += count;
	}

	tell(): number {
		return this.totalBits - bitLength(this.range);
	}

	tellFrac(): number {
		return tellFraction(this.totalBits, this.range);
	}

	done(): Uint8Array {
		const unused = this.finishRange();
		this.flushWindow(8);
		this.mergeLastBits(unused);
		return this.buffer;
	}

	/** Writes the fewest bits that pin the final value inside the range; returns how many bits of the last byte stay free. */
	private finishRange(): number {
		let bits = 32 - bitLength(this.range);
		let mask = Math.floor((CODE_TOP - 1) / 2 ** bits);
		let end = Math.floor((this.low + mask) / (mask + 1)) * (mask + 1);
		if (end + mask >= this.low + this.range) {
			bits++;
			mask = Math.floor(mask / 2);
			end = Math.floor((this.low + mask) / (mask + 1)) * (mask + 1);
		}
		for (; bits > 0; bits -= 8) {
			this.carryOut(Math.floor(end / CODE_SHIFT));
			end = (end % CODE_SHIFT) * 256;
		}
		if (this.held >= 0 || this.pending > 0) this.carryOut(0);
		return -bits;
	}

	/** Moves whole bytes of raw bits to the back of the buffer while more than `keep` - 1 bits wait. */
	private flushWindow(keep: number): void {
		while (this.windowBits >= keep) {
			this.writeBack(this.window & 0xff);
			this.window >>>= 8;
			this.windowBits -= 8;
		}
	}

	/** Puts the raw bits left over, fewer than eight, into the free low bits of the byte before the back. */
	private mergeLastBits(free: number): void {
		if (this.windowBits === 0 || this.back >= this.size) return;
		const at = this.size - this.back - 1;
		const fits = this.front + this.back < this.size || free >= this.windowBits;
		const bits = fits ? this.window : this.window & ((1 << free) - 1);
		this.buffer[at] = (this.buffer[at] ?? 0) | bits;
	}

	private normalize(): void {
		while (this.range <= CODE_BOTTOM) {
			this.carryOut(Math.floor(this.low / CODE_SHIFT));
			this.low = (this.low % CODE_SHIFT) * 256;
			this.range *= 256;
			this.totalBits += SYMBOL_BITS;
		}
	}

	/** Takes the next byte of the low end, with a possible carry in bit 8, holding 0xFF bytes until the carry is known. */
	private carryOut(value: number): void {
		if (value === 0xff) {
			this.pending++;
			return;
		}
		const carry = value >> 8;
		if (this.held >= 0) this.writeFront(this.held + carry);
		for (; this.pending > 0; this.pending--) this.writeFront((0xff + carry) & 0xff);
		this.held = value & 0xff;
	}

	private writeFront(byte: number): void {
		if (this.front + this.back < this.size) this.buffer[this.front++] = byte & 0xff;
	}

	private writeBack(byte: number): void {
		if (this.front + this.back >= this.size) return;
		this.back++;
		this.buffer[this.size - this.back] = byte & 0xff;
	}
}

/** A range encoder that fills a buffer of `size` bytes. */
export function rangeEncoder(size: number): RangeEncoder {
	return new Encoder(size);
}
