import type { LsbReader } from "./lsb-reader.ts";
import type { VorbisCodebook } from "./read-vorbis-codebook.ts";

/** A residue of the setup header: it adds a packet's residue to the vectors of the channels of a submap. */
export interface VorbisResidue {
	/** Adds the residue to each vector of `n` values, skipping the vectors of silent channels. */
	decode(
		reader: LsbReader,
		books: readonly VorbisCodebook[],
		vectors: Float64Array[],
		silent: boolean[],
	): void;
}

interface ResidueSetup {
	type: number;
	begin: number;
	end: number;
	partitionSize: number;
	classifications: number;
	classBook: number;
	/** By classification, the book of each of the 8 passes, -1 for none. */
	books: number[][];
}

/** The most classifications of partitions a packet's residue may hold per channel. */
const MAX_PARTITIONS = 1 << 16;

function readSetup(reader: LsbReader, type: number): ResidueSetup {
	const begin = reader.bits(24);
	const end = reader.bits(24);
	const partitionSize = reader.bits(24) + 1;
	const classifications = reader.bits(6) + 1;
	const classBook = reader.bits(8);
	const cascades = Array.from({ length: classifications }, () => {
		const low = reader.bits(3);
		return reader.bit() === 1 ? reader.bits(5) * 8 + low : low;
	});
	const books = cascades.map((cascade) =>
		Array.from({ length: 8 }, (_, pass) => ((cascade >> pass) & 1 ? reader.bits(8) : -1)),
	);
	return { type, begin, end, partitionSize, classifications, classBook, books };
}

/** The classification of each partition of a codeword of the class book, the first partition's highest. */
function classesOf(value: number, setup: ResidueSetup, count: number): number[] {
	const classes = new Array<number>(count);
	let rest = value;
	for (let i = count - 1; i >= 0; i--) {
		classes[i] = rest % setup.classifications;
		rest = Math.floor(rest / setup.classifications);
	}
	return classes;
}

/** The values of the next vector book `book` codes, or undefined at a damaged code. */
function entryValues(reader: LsbReader, book: VorbisCodebook): Float64Array | undefined {
	const entry = book.code.decode(reader.bit);
	if (entry === undefined || book.values === undefined) return undefined;
	return book.values.subarray(entry * book.dimensions, (entry + 1) * book.dimensions);
}

/** A partition to add to: the vector, where the partition starts, its size, and the residue type. */
interface PartitionSpan {
	vector: Float64Array;
	at: number;
	size: number;
	type: number;
}

/** Adds a partition: interleaved by dimension for type 0, in order for types 1 and 2. */
function addPartition(reader: LsbReader, book: VorbisCodebook, span: PartitionSpan) {
	const { vector, at, size, type } = span;
	const step = Math.floor(size / book.dimensions);
	const interleaved = type === 0;
	const [count, stride, advance] = interleaved ? [step, step, 1] : [size, 1, book.dimensions];
	for (let i = 0; i < count; i += advance) {
		const values = entryValues(reader, book);
		if (values === undefined) return;
		values.forEach((value, k) => {
			const index = at + i + k * stride;
			vector[index] = (vector[index] ?? 0) + value;
		});
	}
}

/** Where a packet's partitions lie in vectors of `size`: the first value, their count, and the codewords' partitions. */
interface Partitions {
	begin: number;
	count: number;
	classBook: VorbisCodebook;
}

function partitionsOf(
	setup: ResidueSetup,
	books: readonly VorbisCodebook[],
	size: number,
): Partitions | undefined {
	const [begin, end] = [Math.min(setup.begin, size), Math.min(setup.end, size)];
	const count = Math.min(
		Math.floor(Math.max(0, end - begin) / setup.partitionSize),
		MAX_PARTITIONS,
	);
	const classBook = books[setup.classBook];
	return count === 0 || classBook === undefined ? undefined : { begin, count, classBook };
}

/** What decoding one pass of the partitions takes. */
interface Pass {
	setup: ResidueSetup;
	books: readonly VorbisCodebook[];
	vectors: Float64Array[];
	classes: number[][];
	partitions: Partitions;
	pass: number;
}

/** Reads each channel's classifications of the codeword of partitions from `first`. */
function readClasses(reader: LsbReader, step: Pass, first: number): void {
	const perWord = step.partitions.classBook.dimensions;
	for (const list of step.classes) {
		const word = step.partitions.classBook.code.decode(reader.bit) ?? 0;
		list.splice(first, perWord, ...classesOf(word, step.setup, perWord));
	}
}

/** Adds each channel's partition `partition` with the book its classification gives for this pass. */
function decodePartition(reader: LsbReader, step: Pass, partition: number): void {
	const { setup, books, vectors, classes } = step;
	const at = step.partitions.begin + partition * setup.partitionSize;
	vectors.forEach((vector, channel) => {
		const classification = classes[channel]?.[partition] ?? 0;
		const book = books[setup.books[classification]?.[step.pass] ?? -1];
		if (book !== undefined)
			addPartition(reader, book, { vector, at, size: setup.partitionSize, type: setup.type });
	});
}

/** Decodes one pass over every partition, the first pass reading each codeword's classifications as it reaches it. */
function decodePass(reader: LsbReader, step: Pass): void {
	const perWord = step.partitions.classBook.dimensions;
	for (let partition = 0; partition < step.partitions.count; partition++) {
		if (step.pass === 0 && partition % perWord === 0) readClasses(reader, step, partition);
		decodePartition(reader, step, partition);
	}
}

/** Decodes the residue of the vectors to be coded, pass by pass and partition by partition, as residue types 0 and 1 do. */
function decodeVectors(
	reader: LsbReader,
	setup: ResidueSetup,
	books: readonly VorbisCodebook[],
	vectors: Float64Array[],
) {
	const partitions = partitionsOf(setup, books, vectors[0]?.length ?? 0);
	if (partitions === undefined) return;
	const classes = vectors.map(() =>
		new Array<number>(partitions.count + partitions.classBook.dimensions).fill(0),
	);
	for (let pass = 0; pass < 8 && !reader.ended; pass++) {
		decodePass(reader, { setup, books, vectors, classes, partitions, pass });
	}
}

/** Residue type 2: the channels interleaved into one vector, decoded as type 1, then spread back. */
function decodeInterleaved(
	reader: LsbReader,
	setup: ResidueSetup,
	books: readonly VorbisCodebook[],
	vectors: Float64Array[],
) {
	const n = vectors[0]?.length ?? 0;
	const channels = vectors.length;
	const joined = new Float64Array(n * channels);
	decodeVectors(reader, setup, books, [joined]);
	vectors.forEach((vector, channel) => {
		for (let i = 0; i < n; i++)
			vector[i] = (vector[i] ?? 0) + (joined[i * channels + channel] ?? 0);
	});
}

/** A residue of type 0, 1 or 2 of the setup header. */
export function readVorbisResidue(reader: LsbReader): VorbisResidue {
	const type = reader.bits(16);
	if (type > 2) throw new Error("The Vorbis residue type is reserved.");
	const setup = readSetup(reader, type);
	return {
		decode: (packet, books, vectors, silent) => {
			if (type === 2) {
				if (silent.every(Boolean)) return;
				decodeInterleaved(packet, setup, books, vectors);
				return;
			}
			const coded = vectors.filter((_, channel) => !silent[channel]);
			if (coded.length > 0) decodeVectors(packet, setup, books, coded);
		},
	};
}
