import { joinBytes } from "../../../shared/join-bytes.ts";
import { type BitWriter, bitWriter } from "./bit-writer.ts";
import { flacChecksum } from "./flac-checksum.ts";
import { flacSubframe, type SubframeOptions } from "./flac-subframe.ts";

/** The FLAC Export options: the compression level, 0 (fastest) to 8 (best), and 16 or 24 bits per sample. */
export interface FlacOptions {
	level: number;
	bitDepth: number;
}

/** Samples per block: every frame holds this many, but the last, which holds what is left. */
const BLOCK_SIZE = 4096;
/** The frame header's code for a block of BLOCK_SIZE samples. */
const BLOCK_SIZE_CODE = 12;
/** The fewest samples a block may hold: decoders drop a smaller last block. */
const MIN_BLOCK_SIZE = 16;
/** The frame header's code for a block whose size follows the frame number, less one, in 16 bits. */
const SIZE_FOLLOWS = 7;
/** The frame header's codes for common rates; any other rate is read from STREAMINFO (code 0). */
const RATE_CODES = new Map([
	[88200, 1],
	[176400, 2],
	[192000, 3],
	[8000, 4],
	[16000, 5],
	[22050, 6],
	[24000, 7],
	[32000, 8],
	[44100, 9],
	[48000, 10],
	[96000, 11],
]);
/** The frame header's code for 16 and 24 bits per sample. */
const SAMPLE_SIZE_CODES = new Map([
	[16, 4],
	[24, 6],
]);

/** The fixed predictor and partition orders each level tries: higher levels try more, compressing better. */
function subframeOptions(options: FlacOptions): SubframeOptions {
	const { level, bitDepth } = options;
	return {
		bitsPerSample: bitDepth,
		maxPredictor: level < 1 ? 2 : 4,
		maxPartition: level < 3 ? 3 : level < 6 ? 4 : 6,
		constant: true,
	};
}

/** The samples of each channel as integers of `bits` bits, clipped to the range they can hold. */
function integers(channels: readonly Float32Array[], bits: number): Int32Array[] {
	const scale = 2 ** (bits - 1);
	return channels.map((samples) =>
		Int32Array.from(samples, (sample) =>
			Math.max(-scale, Math.min(scale - 1, Math.round(sample * scale))),
		),
	);
}

interface Stream {
	channels: number;
	rate: number;
	bitDepth: number;
	frames: number;
	/** Samples per block. */
	blockSize: number;
}

/** BLOCK_SIZE, or a little less where that would leave a last block under MIN_BLOCK_SIZE samples. */
function blockSizeFor(frames: number): number {
	let size = BLOCK_SIZE;
	while (frames > size && frames % size !== 0 && frames % size < MIN_BLOCK_SIZE) size--;
	return size;
}

/** The STREAMINFO block: block sizes, rate, channels, bits per sample and length; frame sizes and MD5 left unknown. */
function streamInfo(stream: Stream, last: boolean): Uint8Array {
	const writer = bitWriter(38);
	writer.write(last ? 1 : 0, 1);
	writer.write(0, 7);
	writer.write(34, 24);
	writer.write(stream.blockSize, 16);
	writer.write(stream.blockSize, 16);
	writer.write(0, 24);
	writer.write(0, 24);
	writer.write(stream.rate, 20);
	writer.write(stream.channels - 1, 3);
	writer.write(stream.bitDepth - 1, 5);
	writer.write(stream.frames, 36);
	for (let i = 0; i < 16; i++) writer.write(0, 8);
	return writer.bytes();
}

/** Writes the frame number as FLAC codes it: like a UTF-8 character, extended to 36 bits. */
function writeFrameNumber(writer: BitWriter, index: number): void {
	if (index < 0x80) {
		writer.write(index, 8);
		return;
	}
	const tail: number[] = [];
	let value = index;
	for (let room = 0x20; value >= room; room >>= 1) {
		tail.unshift(0x80 | (value & 0x3f));
		value = Math.floor(value / 64);
	}
	writer.write(((0xff << (7 - tail.length)) & 0xff) | value, 8);
	for (const byte of tail) writer.write(byte, 8);
}

interface Block {
	index: number;
	size: number;
	stream: Stream;
}

/** Writes the frame header up to and with its CRC-8. */
function writeFrameHeader(writer: BitWriter, block: Block): void {
	const { size, stream } = block;
	writer.write(0x3ffe, 14);
	writer.write(0, 2);
	writer.write(size === BLOCK_SIZE ? BLOCK_SIZE_CODE : SIZE_FOLLOWS, 4);
	writer.write(RATE_CODES.get(stream.rate) ?? 0, 4);
	writer.write(stream.channels - 1, 4);
	writer.write(SAMPLE_SIZE_CODES.get(stream.bitDepth) ?? 0, 3);
	writer.write(0, 1);
	writeFrameNumber(writer, block.index);
	if (size !== BLOCK_SIZE) writer.write(size - 1, 16);
	writer.write(flacChecksum(writer.bytes(), 8), 8);
}

/** One frame: its header, a subframe per channel, and the CRC-16 of it all. */
function frame(samples: Int32Array[], block: Block, options: SubframeOptions): Uint8Array {
	const writer = bitWriter(block.size * samples.length * 3 + 32);
	writeFrameHeader(writer, block);
	const start = block.index * block.stream.blockSize;
	for (const channel of samples) {
		flacSubframe(writer, channel.subarray(start, start + block.size), options);
	}
	writer.align();
	writer.write(flacChecksum(writer.bytes(), 16), 16);
	return writer.bytes();
}

/** The channels at `rate` Hz as a FLAC file, coded with fixed predictors and Rice codes, which loses nothing. */
export function encodeFlac(
	channels: readonly Float32Array[],
	rate: number,
	options: FlacOptions,
): Uint8Array {
	const frames = channels[0]?.length ?? 0;
	const blockSize = blockSizeFor(frames);
	const stream = { channels: channels.length, rate, bitDepth: options.bitDepth, frames, blockSize };
	const samples = integers(channels, options.bitDepth);
	const coding = subframeOptions(options);
	const parts = [new TextEncoder().encode("fLaC"), streamInfo(stream, true)];
	for (let index = 0; index * blockSize < frames; index++) {
		const size = Math.min(blockSize, frames - index * blockSize);
		const last = (index + 1) * blockSize >= frames;
		// Decoders built on codec-parser, as in browsers, drop a last frame that holds a constant subframe.
		parts.push(frame(samples, { index, size, stream }, { ...coding, constant: !last }));
	}
	return joinBytes(parts);
}
