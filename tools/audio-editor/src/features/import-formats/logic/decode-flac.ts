import { type BitReader, bitReader } from "./bit-reader.ts";
import { readFlacSubframe } from "./read-flac-subframe.ts";

/** What the STREAMINFO block says of the whole stream. */
interface StreamInfo {
	sampleRate: number;
	channels: number;
	bits: number;
	/** The samples per channel, 0 when unknown. */
	total: number;
}

/** What a frame's header says: its block size, channel assignment and sample size. */
interface FrameHeader {
	size: number;
	assignment: number;
	bits: number;
}

/** The sample sizes of the frame header's codes; 0 takes the stream's. */
const SAMPLE_BITS = [0, 8, 12, 0, 16, 20, 24, 32];
/** The bytes at the end of the header that the sample rate codes 12, 13 and 14 add. */
const RATE_BYTES: Record<number, number> = { 12: 1, 13: 2, 14: 2 };
/** The sync code that starts every frame, the 14 bits 11111111111110. */
const SYNC = 0x3ffe;

/** The STREAMINFO block, which follows "fLaC"; the metadata blocks after it are skipped. */
function streamInfo(reader: BitReader): StreamInfo {
	reader.position = 4 * 8 + 4 * 8 + 10 * 8;
	const sampleRate = reader.bits(20);
	const channels = reader.bits(3) + 1;
	const bits = reader.bits(5) + 1;
	const total = reader.bits(36);
	return { sampleRate, channels, bits, total };
}

/** Moves the reader past every metadata block to the first frame. */
function skipMetadata(reader: BitReader): void {
	reader.position = 4 * 8;
	let last = 0;
	while (last === 0) {
		last = reader.bit();
		reader.bits(7);
		const length = reader.bits(24);
		reader.position += length * 8;
	}
}

/** Skips the frame or sample number, coded like a UTF-8 character of up to 7 bytes. */
function skipCodedNumber(reader: BitReader): void {
	let length = 0;
	while (length < 8 && reader.bit() === 1) length++;
	reader.position += Math.max(0, 7 - length);
	reader.position += Math.max(0, length - 1) * 8;
}

/** The block size of a frame header's code, reading the 8 or 16 bits codes 6 and 7 add. */
function blockSize(reader: BitReader, code: number): number {
	if (code === 1) return 192;
	if (code >= 2 && code <= 5) return 576 << (code - 2);
	if (code === 6) return reader.bits(8) + 1;
	if (code === 7) return reader.bits(16) + 1;
	if (code >= 8) return 256 << (code - 8);
	throw new Error("The FLAC block size is reserved.");
}

/** The header of the frame at the reader, which ends with its CRC-8; undefined where no frame starts. */
function frameHeader(reader: BitReader, info: StreamInfo): FrameHeader | undefined {
	if (reader.bits(14) !== SYNC) return undefined;
	reader.bits(2);
	const sizeCode = reader.bits(4);
	const rateCode = reader.bits(4);
	const assignment = reader.bits(4);
	const bits = SAMPLE_BITS[reader.bits(3)] || info.bits;
	reader.bit();
	skipCodedNumber(reader);
	const size = blockSize(reader, sizeCode);
	reader.position += (RATE_BYTES[rateCode] ?? 0) * 8 + 8;
	return { size, assignment, bits };
}

/** The extra bit the side channel of each stereo assignment needs, by channel. */
function sideBits(assignment: number, channel: number): number {
	if (assignment === 8 || assignment === 10) return channel;
	if (assignment === 9) return 1 - channel;
	return 0;
}

/** Left and right from the two coded channels of assignments 8 (left/side), 9 (side/right) and 10 (mid/side). */
const RESTORE: Record<number, (first: number, second: number) => [number, number]> = {
	8: (left, side) => [left, left - side],
	9: (side, right) => [side + right, right],
	10: (half, side) => {
		const mid = half * 2 + (side % 2 !== 0 ? 1 : 0);
		return [(mid + side) / 2, (mid - side) / 2];
	},
};

/** Undoes the stereo decorrelation of assignments 8 (left/side), 9 (side/right) and 10 (mid/side). */
function decorrelate(assignment: number, [a, b]: Float64Array[]): void {
	if (a === undefined || b === undefined || assignment < 8) return;
	const restore = RESTORE[assignment];
	for (let i = 0; i < a.length && restore !== undefined; i++) {
		const [left, right] = restore(a[i] ?? 0, b[i] ?? 0);
		a[i] = left;
		b[i] = right;
	}
}

/** The channels of one frame, as integers, with the reader moved past its CRC-16. */
function decodeFrame(reader: BitReader, header: FrameHeader): Float64Array[] {
	const count = header.assignment < 8 ? header.assignment + 1 : 2;
	if (header.assignment > 10) throw new Error("The FLAC channel assignment is reserved.");
	const channels = Array.from({ length: count }, (_, channel) =>
		readFlacSubframe(reader, header.size, header.bits + sideBits(header.assignment, channel)),
	);
	decorrelate(header.assignment, channels);
	reader.alignToByte();
	reader.position += 16;
	return channels;
}

/** Joins the frames' channels into one array per channel, each sample scaled from `bits` bits to -1 to 1. */
function joined(frames: Float64Array[][], info: StreamInfo): Float32Array[] {
	const length = frames.reduce((sum, frame) => sum + (frame[0]?.length ?? 0), 0);
	const total = info.total > 0 ? Math.min(info.total, length) : length;
	const scale = 2 ** (info.bits - 1);
	return Array.from({ length: info.channels }, (_, channel) => {
		const out = new Float32Array(length);
		let at = 0;
		for (const frame of frames) {
			const samples = frame[channel] ?? new Float64Array();
			out.set(
				samples.map((sample) => sample / scale),
				at,
			);
			at += samples.length;
		}
		return out.subarray(0, total);
	});
}

/** The audio of a FLAC file, every frame decoded, its samples scaled as WAV import scales them; yields the share of the file decoded after each frame. */
export function* decodeFlac(
	bytes: Uint8Array,
): Generator<number, { sampleRate: number; channels: Float32Array[] }, void> {
	const reader = bitReader(bytes);
	const info = streamInfo(reader);
	skipMetadata(reader);
	const frames: Float64Array[][] = [];
	while (reader.position + 32 <= bytes.length * 8) {
		const header = frameHeader(reader, info);
		if (header === undefined) break;
		const channels = decodeFrame(reader, header);
		if (channels.length !== info.channels) throw new Error("The FLAC channels change.");
		frames.push(channels);
		yield reader.position / (bytes.length * 8);
	}
	return { sampleRate: info.sampleRate, channels: joined(frames, info) };
}
