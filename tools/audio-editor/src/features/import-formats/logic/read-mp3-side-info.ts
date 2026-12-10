import type { BitReader } from "./bit-reader.ts";
import type { Mp3FrameHeader } from "./mp3-frame-header.ts";

/** How one channel of one granule is coded, as the side information gives it. */
export interface Mp3Granule {
	/** The bits of scale factors and spectrum in the main data. */
	part23Length: number;
	/** Half the values of the spectrum coded in pairs. */
	bigValues: number;
	globalGain: number;
	scaleCompress: number;
	/** 0 normal, 1 start, 2 short and 3 stop blocks. */
	blockType: number;
	/** Whether the two lowest subbands stay long in a frame of short blocks. */
	mixed: boolean;
	/** The big-values tables of the three regions. */
	tables: number[];
	/** The short windows' gain reductions, in steps of 8 of the global gain. */
	subblockGains: number[];
	/** The scale factor bands of the first and second regions less one, when not window switching. */
	regionCounts: number[];
	preflag: boolean;
	scaleShift: number;
	/** The count1 table: 32 for A, 33 for B. */
	count1Table: number;
}

/** A frame's side information: where its main data starts, which scale factors repeat, and each granule's coding. */
export interface Mp3SideInfo {
	/** How many bytes before this frame's own main data its main data starts. */
	mainDataBegin: number;
	/** By channel, for each of the four groups of scale factor bands, whether granule 1 takes granule 0's (MPEG-1 only). */
	shared: boolean[][];
	/** By granule, then channel. */
	granules: Mp3Granule[][];
}

/** The window switching fields: block type, mixed, two tables and the short windows' gains. */
function readSwitched(reader: BitReader) {
	const blockType = reader.bits(2);
	const mixed = reader.bit() === 1;
	const tables = [reader.bits(5), reader.bits(5), 0];
	const subblockGains = [reader.bits(3), reader.bits(3), reader.bits(3)];
	return { blockType, mixed, tables, subblockGains, regionCounts: [0, 0] };
}

/** The fields of a normal block: three tables and the sizes of the first two regions. */
function readNormal(reader: BitReader) {
	const tables = [reader.bits(5), reader.bits(5), reader.bits(5)];
	const regionCounts = [reader.bits(4), reader.bits(3)];
	return { blockType: 0, mixed: false, tables, subblockGains: [0, 0, 0], regionCounts };
}

function readGranule(reader: BitReader, mpeg1: boolean): Mp3Granule {
	const part23Length = reader.bits(12);
	const bigValues = reader.bits(9);
	const globalGain = reader.bits(8);
	const scaleCompress = reader.bits(mpeg1 ? 4 : 9);
	const blocks = reader.bit() === 1 ? readSwitched(reader) : readNormal(reader);
	const preflag = mpeg1 ? reader.bit() === 1 : false;
	const scaleShift = reader.bit() + 1;
	const count1Table = 32 + reader.bit();
	return {
		part23Length,
		bigValues,
		globalGain,
		scaleCompress,
		...blocks,
		preflag,
		scaleShift,
		count1Table,
	};
}

/** The side information that follows a frame's header and any CRC. */
export function readMp3SideInfo(reader: BitReader, header: Mp3FrameHeader): Mp3SideInfo {
	const mpeg1 = header.granules === 2;
	const { channels } = header;
	const mainDataBegin = reader.bits(mpeg1 ? 9 : 8);
	reader.bits(mpeg1 ? (channels === 1 ? 5 : 3) : channels);
	const shared = Array.from({ length: channels }, () =>
		Array.from({ length: 4 }, () => mpeg1 && reader.bit() === 1),
	);
	const granules = Array.from({ length: header.granules }, () =>
		Array.from({ length: channels }, () => readGranule(reader, mpeg1)),
	);
	return { mainDataBegin, shared, granules };
}
