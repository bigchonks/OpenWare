import type { LsbReader } from "./lsb-reader.ts";
import { readVorbisCodebook, type VorbisCodebook } from "./read-vorbis-codebook.ts";
import { readVorbisFloor, type VorbisFloor } from "./read-vorbis-floor.ts";
import { readVorbisResidue, type VorbisResidue } from "./read-vorbis-residue.ts";

/** A mapping: the channel pairs coupled as magnitude and angle, each channel's submap, and each submap's floor and residue. */
export interface VorbisMapping {
	couplings: [magnitude: number, angle: number][];
	mux: number[];
	submaps: { floor: number; residue: number }[];
}

/** A mode: whether it uses long blocks, and its mapping. */
interface VorbisMode {
	long: boolean;
	mapping: number;
}

/** Everything the setup header sets up, which every audio packet is decoded with. */
export interface VorbisSetup {
	books: VorbisCodebook[];
	floors: VorbisFloor[];
	residues: VorbisResidue[];
	mappings: VorbisMapping[];
	modes: VorbisMode[];
}

/** The number of bits needed to hold `value`. */
const ilog = (value: number) => (value <= 0 ? 0 : Math.floor(Math.log2(value)) + 1);

/** `count` items, each read by `read`. */
const list = <T>(count: number, read: () => T): T[] => Array.from({ length: count }, read);

function readMapping(reader: LsbReader, channels: number): VorbisMapping {
	if (reader.bits(16) !== 0) throw new Error("The Vorbis mapping type is reserved.");
	const submapCount = reader.bit() === 1 ? reader.bits(4) + 1 : 1;
	const width = ilog(channels - 1);
	const couplingCount = reader.bit() === 1 ? reader.bits(8) + 1 : 0;
	const couplings = list(couplingCount, (): [number, number] => [
		reader.bits(width),
		reader.bits(width),
	]);
	if (reader.bits(2) !== 0) throw new Error("The Vorbis mapping is damaged.");
	const mux = list(channels, () => (submapCount > 1 ? reader.bits(4) : 0));
	const submaps = list(submapCount, () => {
		reader.bits(8);
		return { floor: reader.bits(8), residue: reader.bits(8) };
	});
	return { couplings, mux, submaps };
}

function readMode(reader: LsbReader): VorbisMode {
	const long = reader.bit() === 1;
	reader.bits(32);
	return { long, mapping: reader.bits(8) };
}

/** The setup header of a stream of `channels` channels, after its packet type and "vorbis". */
export function readVorbisSetup(reader: LsbReader, channels: number): VorbisSetup {
	const books = list(reader.bits(8) + 1, () => readVorbisCodebook(reader));
	const times = list(reader.bits(6) + 1, () => reader.bits(16));
	if (times.some((time) => time !== 0)) throw new Error("The Vorbis time domain type is reserved.");
	const floors = list(reader.bits(6) + 1, () => readVorbisFloor(reader));
	const residues = list(reader.bits(6) + 1, () => readVorbisResidue(reader));
	const mappings = list(reader.bits(6) + 1, () => readMapping(reader, channels));
	const modes = list(reader.bits(6) + 1, () => readMode(reader));
	if (reader.ended || reader.bit() !== 1) throw new Error("The Vorbis setup header is damaged.");
	return { books, floors, residues, mappings, modes };
}
