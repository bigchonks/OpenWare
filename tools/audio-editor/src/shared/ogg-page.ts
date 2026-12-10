import { joinBytes } from "./join-bytes.ts";

/** The CRC-32 table Ogg uses: generator 0x04C11DB7, most significant bit first, no reflection. */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
	let crc = byte << 24;
	for (let bit = 0; bit < 8; bit++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
	return crc >>> 0;
});

function crc32(bytes: Uint8Array): number {
	let crc = 0;
	for (const byte of bytes)
		crc = ((crc << 8) ^ (CRC_TABLE[((crc >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0;
	return crc;
}

/** The lacing values of a packet: 255 for each full segment, then the rest, 0 for an exact multiple. */
const lacing = (length: number) => [
	...new Array<number>(Math.floor(length / 255)).fill(255),
	length % 255,
];

/** Where a page sits in its stream. */
export interface PageHeader {
	/** The codec's position at the end of the last packet the page completes, such as samples at 48 kHz; -1 when it completes none. */
	granule: number;
	/** The page's number in the stream, from 0. */
	sequence: number;
	/** 1 when the page goes on with a packet the page before began, 2 on the first page of the stream, 4 on the last. */
	flags: number;
	serial: number;
}

/**
 * An Ogg page holding `packets`, at most 255 segments of them, with its checksum. With `continues`,
 * the last is the start of a packet the next page goes on with, a whole number of 255-byte segments.
 */
export function oggPage(
	packets: readonly Uint8Array[],
	header: PageHeader,
	continues = false,
): Uint8Array {
	const segments = packets.flatMap((packet) => lacing(packet.length));
	if (continues) segments.pop();
	const head = new Uint8Array(27 + segments.length);
	const view = new DataView(head.buffer);
	head.set(new TextEncoder().encode("OggS"), 0);
	head[5] = header.flags;
	view.setUint32(6, header.granule % 2 ** 32, true);
	view.setUint32(10, Math.floor(header.granule / 2 ** 32), true);
	view.setUint32(14, header.serial, true);
	view.setUint32(18, header.sequence, true);
	head[26] = segments.length;
	head.set(segments, 27);
	const page = joinBytes([head, ...packets]);
	new DataView(page.buffer).setUint32(22, crc32(page), true);
	return page;
}
