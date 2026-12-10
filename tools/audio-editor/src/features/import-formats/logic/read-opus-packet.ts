/** The frames of one Opus packet, its table of contents byte, and the bytes it took of a multistream packet. */
export interface OpusPacket {
	toc: number;
	frames: Uint8Array[];
	length: number;
}

/** The most frames a packet holds: 120 ms of 2.5 ms frames. */
const MAX_FRAMES = 48;

/** Reads the packet's sizes and padding from the front, as RFC 6716 section 3.2 codes them. */
class Cursor {
	at = 1;
	private readonly bytes: Uint8Array;

	constructor(bytes: Uint8Array) {
		this.bytes = bytes;
	}

	byte(): number {
		if (this.at >= this.bytes.length) throw new Error("The Opus packet is cut short.");
		return this.bytes[this.at++] ?? 0;
	}

	/** A frame size: one byte below 252, else two. */
	size(): number {
		const first = this.byte();
		return first < 252 ? first : this.byte() * 4 + first;
	}

	/** The padding length of a code 3 packet: bytes of 255 add 254 each and go on. */
	padding(): number {
		let total = 0;
		for (let value = 255; value === 255; ) {
			value = this.byte();
			total += value === 255 ? 254 : value;
		}
		return total;
	}
}

/** The sizes of a packet's frames, and the padding after them. */
interface Layout {
	sizes: number[];
	padding: number;
}

/** The sizes of a code 3 packet's frames: each given when the rates vary, else equal shares of what is left. */
function code3Sizes(cursor: Cursor, packet: Uint8Array, selfDelimited: boolean): Layout {
	const header = cursor.byte();
	const count = header & 0x3f;
	if (count === 0 || count > MAX_FRAMES) throw new Error("The Opus packet holds no frames.");
	const padding = header & 0x40 ? cursor.padding() : 0;
	if (header & 0x80) {
		const sizes = Array.from({ length: count - 1 }, () => cursor.size());
		const known = sizes.reduce((sum, size) => sum + size, 0);
		const last = selfDelimited ? cursor.size() : packet.length - cursor.at - padding - known;
		return { sizes: [...sizes, last], padding };
	}
	const each = selfDelimited ? cursor.size() : (packet.length - cursor.at - padding) / count;
	return { sizes: new Array<number>(count).fill(each), padding };
}

/** The sizes of `count`, one or two, equal frames: the coded size when self-delimited, else equal shares of the rest. */
function equalSizes(
	cursor: Cursor,
	packet: Uint8Array,
	[count = 1, selfDelimited = 0]: number[],
): number[] {
	const each = selfDelimited ? cursor.size() : (packet.length - cursor.at) / count;
	return new Array<number>(count).fill(each);
}

/** The sizes of a code 2 packet's two frames: the first coded, the second coded too when self-delimited, else the rest. */
function twoSizes(cursor: Cursor, packet: Uint8Array, selfDelimited: boolean): number[] {
	const first = cursor.size();
	return [first, selfDelimited ? cursor.size() : packet.length - cursor.at - first];
}

/** The sizes of the frames of a packet coded with its code 0 to 3. */
function frameSizes(cursor: Cursor, packet: Uint8Array, selfDelimited: boolean): Layout {
	const code = (packet[0] ?? 0) & 3;
	if (code === 3) return code3Sizes(cursor, packet, selfDelimited);
	const sizes =
		code === 2
			? twoSizes(cursor, packet, selfDelimited)
			: equalSizes(cursor, packet, [code + 1, Number(selfDelimited)]);
	return { sizes, padding: 0 };
}

/**
 * The frames of an Opus packet at the start of `bytes`: plain, taking all the bytes, or
 * self-delimited, as every stream of a multistream packet but the last is.
 */
export function readOpusPacket(bytes: Uint8Array, selfDelimited: boolean): OpusPacket {
	if (bytes.length === 0) return { toc: 0, frames: [], length: 0 };
	const cursor = new Cursor(bytes);
	const { sizes, padding } = frameSizes(cursor, bytes, selfDelimited);
	const frames: Uint8Array[] = [];
	for (const size of sizes) {
		if (!Number.isInteger(size) || size < 0 || size > 1275 || cursor.at + size > bytes.length)
			throw new Error("The Opus packet's frame sizes do not fit it.");
		frames.push(bytes.subarray(cursor.at, cursor.at + size));
		cursor.at += size;
	}
	return { toc: bytes[0] ?? 0, frames, length: selfDelimited ? cursor.at + padding : bytes.length };
}
