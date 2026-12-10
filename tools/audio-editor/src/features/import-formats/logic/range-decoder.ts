import { tellFraction } from "../../../shared/tell-fraction.ts";

/**
 * The range decoder of Opus (RFC 6716, section 4.1): symbols come from the front of a frame's
 * bytes, raw bits from its back.
 */
export interface RangeDecoder {
	/** The frame's size in bytes. */
	readonly size: number;
	/** The final range, which seeds the next frame's noise. */
	readonly range: number;
	/** The frequency of the next symbol of a total frequency `total`; update must follow. */
	decode(total: number): number;
	/** decode with a total of 2^`bits`. */
	decodeBin(bits: number): number;
	/** Takes the symbol that spans `low` to `high` of `total` off the stream. */
	update(low: number, high: number, total: number): void;
	/** A bit that is 1 with the probability 1/2^`logp`. */
	bitLogp(logp: number): boolean;
	/** A symbol of an inverse cumulative table whose total is 2^`bits`. */
	icdf(table: readonly number[], bits: number): number;
	/** A value from 0 to `total` - 1, each equally likely. */
	uint(total: number): number;
	/** `count` raw bits from the back of the frame. */
	bits(count: number): number;
	/** The bits used so far, rounded up. */
	tell(): number;
	/** The bits used so far, in eighths of a bit. */
	tellFrac(): number;
	/** Counts every bit of the frame as used, as a silent frame does. */
	useAll(): void;
}

const CODE_TOP = 2 ** 31;
const CODE_BOTTOM = 2 ** 23;
/** The bits of the first byte that go into the value before the rest: 7 of the 8. */
const CODE_EXTRA = 7;
const UINT_BITS = 8;

/** The number of bits `value` needs, 0 for 0. */
const bitLength = (value: number) => (value === 0 ? 0 : 32 - Math.clz32(value));

class Decoder implements RangeDecoder {
	readonly size: number;
	range = 2 ** CODE_EXTRA;
	private readonly bytes: Uint8Array;
	private front = 0;
	private back = 0;
	private window = 0;
	private windowBits = 0;
	private totalBits = 9;
	private value: number;
	private remainder: number;
	private step = 1;

	constructor(bytes: Uint8Array) {
		this.bytes = bytes;
		this.size = bytes.length;
		this.remainder = this.readFront();
		this.value = this.range - 1 - (this.remainder >> (8 - CODE_EXTRA));
		this.normalize();
	}

	decode(total: number): number {
		this.step = Math.floor(this.range / total);
		const symbol = Math.floor(this.value / this.step);
		return total - Math.min(symbol + 1, total);
	}

	decodeBin(bits: number): number {
		return this.decode(2 ** bits);
	}

	update(low: number, high: number, total: number): void {
		const below = this.step * (total - high);
		this.value -= below;
		this.range = low > 0 ? this.step * (high - low) : this.range - below;
		this.normalize();
	}

	bitLogp(logp: number): boolean {
		const step = Math.floor(this.range / 2 ** logp);
		const bit = this.value < step;
		if (!bit) this.value -= step;
		this.range = bit ? step : this.range - step;
		this.normalize();
		return bit;
	}

	icdf(table: readonly number[], bits: number): number {
		const step = Math.floor(this.range / 2 ** bits);
		let symbol = -1;
		let above = this.range;
		let below = this.range;
		do {
			above = below;
			symbol++;
			below = step * (table[symbol] ?? 0);
		} while (this.value < below);
		this.value -= below;
		this.range = above - below;
		this.normalize();
		return symbol;
	}

	uint(total: number): number {
		const top = total - 1;
		const topBits = bitLength(top);
		if (topBits <= UINT_BITS) {
			const symbol = this.decode(total);
			this.update(symbol, symbol + 1, total);
			return symbol;
		}
		const rawBits = topBits - UINT_BITS;
		const highTotal = Math.floor(top / 2 ** rawBits) + 1;
		const high = this.decode(highTotal);
		this.update(high, high + 1, highTotal);
		return Math.min(high * 2 ** rawBits + this.bits(rawBits), top);
	}

	bits(count: number): number {
		while (this.windowBits < count) {
			this.window += this.readBack() * 2 ** this.windowBits;
			this.windowBits += 8;
		}
		const value = this.window % 2 ** count;
		this.window = Math.floor(this.window / 2 ** count);
		this.windowBits -= count;
		this.totalBits += count;
		return value;
	}

	tell(): number {
		return this.totalBits - bitLength(this.range);
	}

	tellFrac(): number {
		return tellFraction(this.totalBits, this.range);
	}

	useAll(): void {
		this.totalBits += this.size * 8 - this.tell();
	}

	private readFront(): number {
		return this.front < this.size ? (this.bytes[this.front++] ?? 0) : 0;
	}

	private readBack(): number {
		return this.back < this.size ? (this.bytes[this.size - ++this.back] ?? 0) : 0;
	}

	private normalize(): void {
		while (this.range <= CODE_BOTTOM) {
			this.totalBits += 8;
			this.range *= 256;
			const previous = this.remainder;
			this.remainder = this.readFront();
			const symbol = ((previous << 8) | this.remainder) >> (8 - CODE_EXTRA);
			this.value = (this.value * 256 + (255 & ~symbol)) % CODE_TOP;
		}
	}
}

/** A range decoder of the frame `bytes`. */
export function rangeDecoder(bytes: Uint8Array): RangeDecoder {
	return new Decoder(bytes);
}
