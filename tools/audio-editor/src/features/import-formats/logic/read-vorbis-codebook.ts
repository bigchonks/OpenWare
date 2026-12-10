import type { LsbReader } from "./lsb-reader.ts";
import { type PrefixCode, prefixCode } from "./prefix-code.ts";

/** A codebook of the setup header: its entries' codes and, for vector quantisation, each entry's values. */
export interface VorbisCodebook {
	dimensions: number;
	entries: number;
	code: PrefixCode;
	/** `dimensions` values per entry, entry by entry; undefined for a book of scalars only. */
	values: Float64Array | undefined;
}

/** The sync pattern every codebook starts with, "BCV". */
const SYNC = 0x564342;
/** The most entries and dimensions a codebook may have, which bounds what a damaged header makes this allocate. */
const MAX_ENTRIES = 1 << 20;

/** The number of bits needed to hold `value`. */
const ilog = (value: number) => (value <= 0 ? 0 : Math.floor(Math.log2(value)) + 1);

/** A float32 packed as Vorbis packs it: 21 bits of mantissa, 10 of exponent and a sign. */
function unpackFloat(packed: number): number {
	const mantissa = packed % 2 ** 21;
	const exponent = Math.floor(packed / 2 ** 21) % 2 ** 10;
	const sign = packed >= 2 ** 31 ? -1 : 1;
	return sign * mantissa * 2 ** (exponent - 788);
}

/** The code lengths of entries in runs of rising length, from the first length on. */
function readRuns(reader: LsbReader, entries: number): number[] {
	const lengths: number[] = [];
	for (let length = reader.bits(5) + 1; lengths.length < entries && length <= 32; length++) {
		const run = Math.min(reader.bits(ilog(entries - lengths.length)), entries - lengths.length);
		lengths.push(...new Array<number>(run).fill(length));
	}
	return lengths;
}

/** The code length of each entry, 0 for an unused one: in entry order, sparse, or in runs of rising length. */
function readLengths(reader: LsbReader, entries: number): number[] {
	if (reader.bit() === 1) return readRuns(reader, entries);
	const sparse = reader.bit() === 1;
	const used = () => !sparse || reader.bit() === 1;
	return Array.from({ length: entries }, () => (used() ? reader.bits(5) + 1 : 0));
}

const valueAt = (values: readonly number[], i: number) => values[i] ?? 0;

/** Claims the lowest free code of `length` in the markers, which hold the next free code of each length; returns it. */
function claimCode(marker: number[], length: number): number {
	const code = valueAt(marker, length);
	let entry = code;
	for (let j = length; j > 0; j--) {
		if (valueAt(marker, j) % 2 === 1) {
			marker[j] = j === 1 ? valueAt(marker, 1) + 1 : valueAt(marker, j - 1) * 2;
			break;
		}
		marker[j] = valueAt(marker, j) + 1;
	}
	for (let j = length + 1; j < 33 && Math.floor(valueAt(marker, j) / 2) === entry; j++) {
		entry = valueAt(marker, j);
		marker[j] = valueAt(marker, j - 1) * 2;
	}
	return code;
}

/**
 * The codes of the lengths, as the Vorbis specification assigns them: each entry in turn takes the
 * lowest code of its length that no earlier code is a prefix of, or has as a prefix.
 */
function assignCodes(lengths: readonly number[]): number[] {
	const marker = new Array<number>(33).fill(0);
	return lengths.map((length) => (length === 0 ? 0 : claimCode(marker, length)));
}

/** The code of the lengths; a book of one used entry reads it from either bit, having no other. */
function codeOf(lengths: readonly number[]): PrefixCode {
	const code = prefixCode(lengths, assignCodes(lengths));
	const used = lengths.flatMap((length, entry) => (length > 0 ? [entry] : []));
	const [only] = used;
	if (used.length !== 1 || only === undefined) return code;
	return { decode: (bit) => code.decode(bit) ?? only };
}

/** The number of distinct values a lattice book of `entries` holds per dimension: the largest r with r^dimensions ≤ entries. */
function latticeValues(entries: number, dimensions: number): number {
	let r = Math.floor(entries ** (1 / dimensions));
	while ((r + 1) ** dimensions <= entries) r++;
	while (r > 0 && r ** dimensions > entries) r--;
	return r;
}

/** How a book's entries take their multiplicands: lookup type 1 or 2, the lattice's values per dimension, and the dimensions. */
interface Lookup {
	type: number;
	lattice: number;
	dimensions: number;
}

/** Which multiplicand dimension `d` of entry `entry` takes: by lattice position for type 1, in order for type 2. */
function multiplicandIndex(lookup: Lookup, entry: number, d: number): number {
	const { type, lattice, dimensions } = lookup;
	return type === 1 ? Math.floor(entry / lattice ** d) % lattice : entry * dimensions + d;
}

/** The vector quantisation values of every entry, for lookup types 1 and 2. */
function readValues(
	reader: LsbReader,
	type: number,
	entries: number,
	dimensions: number,
): Float64Array {
	const minimum = unpackFloat(reader.bits(32));
	const delta = unpackFloat(reader.bits(32));
	const width = reader.bits(4) + 1;
	const sequence = reader.bit() === 1;
	const lookup = { type, lattice: latticeValues(entries, dimensions), dimensions };
	const count = type === 1 ? lookup.lattice : entries * dimensions;
	const multiplicands = Array.from({ length: count }, () => reader.bits(width));
	const values = new Float64Array(entries * dimensions);
	for (let entry = 0; entry < entries; entry++) {
		let last = 0;
		for (let d = 0; d < dimensions; d++) {
			const value =
				valueAt(multiplicands, multiplicandIndex(lookup, entry, d)) * delta + minimum + last;
			values[entry * dimensions + d] = value;
			last = sequence ? value : 0;
		}
	}
	return values;
}

/** A codebook of the setup header. */
export function readVorbisCodebook(reader: LsbReader): VorbisCodebook {
	if (reader.bits(24) !== SYNC) throw new Error("The Vorbis codebook is damaged.");
	const dimensions = reader.bits(16);
	const entries = reader.bits(24);
	if (entries > MAX_ENTRIES || dimensions * entries > MAX_ENTRIES * 8 || dimensions === 0)
		throw new Error("The Vorbis codebook is too large.");
	const lengths = readLengths(reader, entries);
	const type = reader.bits(4);
	if (type > 2) throw new Error("The Vorbis codebook lookup type is reserved.");
	const values = type === 0 ? undefined : readValues(reader, type, entries, dimensions);
	if (reader.ended) throw new Error("The Vorbis setup header is cut short.");
	return { dimensions, entries, code: codeOf(lengths), values };
}
