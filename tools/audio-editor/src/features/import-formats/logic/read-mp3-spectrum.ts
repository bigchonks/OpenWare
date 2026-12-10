import type { BitReader } from "./bit-reader.ts";
import type { Mp3Bands } from "./mp3-bands.ts";
import { type Mp3HuffmanTable, mp3HuffmanTable } from "./mp3-huffman-table.ts";
import type { Mp3Granule } from "./read-mp3-side-info.ts";

/** The lines of a granule's spectrum. */
const LINES = 576;

/** Where the second and third regions of the big values start. */
function regionStarts(granule: Mp3Granule, bands: Mp3Bands): [number, number] {
	if (granule.blockType === 2 && !granule.mixed) return [(bands.short[3] ?? 0) * 3, LINES];
	if (granule.blockType !== 0) return [bands.long[8] ?? 0, LINES];
	const [first = 0, second = 0] = granule.regionCounts;
	return [bands.long[first + 1] ?? LINES, bands.long[Math.min(first + second + 2, 22)] ?? LINES];
}

/** A decoded magnitude with its linbits added when it is 15, then its sign bit read when it is not 0. */
function signed(reader: BitReader, magnitude: number, linbits: number): number {
	const value = magnitude === 15 && linbits > 0 ? 15 + reader.bits(linbits) : magnitude;
	return value !== 0 && reader.bit() === 1 ? -value : value;
}

/** Reads the big values in pairs, each region with its own table. */
function readBigValues(reader: BitReader, granule: Mp3Granule, bands: Mp3Bands, out: Int32Array) {
	const end = Math.min(granule.bigValues * 2, LINES);
	const [region1, region2] = regionStarts(granule, bands);
	const tables = granule.tables.map(mp3HuffmanTable);
	for (let i = 0; i < end; i += 2) {
		const table = tables[i < region1 ? 0 : i < region2 ? 1 : 2] as Mp3HuffmanTable;
		const pair = table.decode(reader);
		out[i] = signed(reader, pair >> 4, table.linbits);
		out[i + 1] = signed(reader, pair & 15, table.linbits);
	}
	return end;
}

/** Reads quadruples of -1, 0 and 1 from `start` until the granule's bits run out; returns where they end. */
function readCount1(
	reader: BitReader,
	granule: Mp3Granule,
	out: Int32Array,
	[start = 0, end = 0]: number[],
) {
	const table = mp3HuffmanTable(granule.count1Table);
	let i = start;
	while (i + 4 <= LINES && reader.position < end) {
		const quadruple = table.decode(reader);
		const values = [8, 4, 2, 1].map((bit) => signed(reader, quadruple & bit ? 1 : 0, 0));
		if (reader.position > end) break;
		out.set(values, i);
		i += 4;
	}
	return i;
}

/**
 * The quantised spectrum of one channel of a granule: Huffman-coded big values, then count1
 * quadruples up to the bit `end` of its part 2 and 3, and the number of lines that may not be 0.
 */
export function readMp3Spectrum(
	reader: BitReader,
	granule: Mp3Granule,
	bands: Mp3Bands,
	end: number,
): { values: Int32Array; coded: number } {
	const values = new Int32Array(LINES);
	const bigEnd = readBigValues(reader, granule, bands, values);
	const coded = readCount1(reader, granule, values, [bigEnd, end]);
	reader.position = end;
	return { values, coded };
}
