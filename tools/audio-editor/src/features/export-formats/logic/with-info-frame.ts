import { joinBytes } from "../../../shared/join-bytes.ts";

/** Layer III bit rates in kbps by index: MPEG-1, then MPEG-2 and 2.5. */
const BITRATES = {
	mpeg1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
	mpeg2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
/** Sample rates by version code (3 MPEG-1, 2 MPEG-2, 0 MPEG-2.5) and index. */
const RATES: Record<number, number[]> = {
	3: [44100, 48000, 32000],
	2: [22050, 24000, 16000],
	0: [11025, 12000, 8000],
};
/** The CRC-16 the LAME tag carries: generator 0x8005, reflected. */
const CRC_TABLE = Uint16Array.from({ length: 256 }, (_, byte) => {
	let crc = byte;
	for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
	return crc;
});
/** The bytes the Xing and LAME tags take after the side information. */
const TAG_BYTES = 52;

const crc16 = (bytes: Uint8Array) =>
	bytes.reduce((crc, byte) => (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0), 0);

/** What a Layer III frame header says. */
interface Frame {
	mpeg1: boolean;
	mono: boolean;
	bitrateIndex: number;
	rate: number;
	length: number;
}

/** The length in bytes of a Layer III frame of these settings, without padding. */
function frameLength(mpeg1: boolean, kbps: number, rate: number): number {
	return Math.floor(((mpeg1 ? 144 : 72) * kbps * 1000) / rate);
}

/** The frame whose header starts at `at`, or undefined where no frame header is. */
function frameAt(bytes: Uint8Array, at: number): Frame | undefined {
	const [b0, b1 = 0, b2 = 0, b3 = 0] = bytes.subarray(at, at + 4);
	if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return undefined;
	const version = (b1 >> 3) & 3;
	const mpeg1 = version === 3;
	const bitrateIndex = b2 >> 4;
	const kbps = (mpeg1 ? BITRATES.mpeg1 : BITRATES.mpeg2)[bitrateIndex] ?? 0;
	const rate = RATES[version]?.[(b2 >> 2) & 3] ?? 0;
	if (kbps === 0 || rate === 0) return undefined;
	const length = frameLength(mpeg1, kbps, rate) + ((b2 >> 1) & 1);
	return { mpeg1, mono: b3 >> 6 === 3, bitrateIndex, rate, length };
}

/** The stream's frames, from its start to the first byte that is not a frame. */
function framesOf(stream: Uint8Array): Frame[] {
	const frames: Frame[] = [];
	for (let at = 0, frame = frameAt(stream, 0); frame; frame = frameAt(stream, at)) {
		frames.push(frame);
		at += frame.length;
	}
	return frames;
}

/** The encoder's delay and the samples the stream holds, which decoders trim the padding to. */
export interface Gapless {
	samples: number;
	delay: number;
	/** True for a variable bit rate stream, whose tag is named Xing rather than Info. */
	variable: boolean;
}

/** The header of the Info frame: the first frame's, unpadded, at the lowest bit rate whose frame holds the tags. */
function infoHeader(
	stream: Uint8Array,
	first: Frame,
	side: number,
): { header: Uint8Array; length: number } {
	const header = stream.slice(0, 4);
	let index = first.bitrateIndex;
	const kbps = (i: number) => (first.mpeg1 ? BITRATES.mpeg1 : BITRATES.mpeg2)[i] ?? 0;
	while (index < 14 && frameLength(first.mpeg1, kbps(index), first.rate) < 4 + side + TAG_BYTES)
		index++;
	header[2] = (index << 4) | ((header[2] ?? 0) & 0x0c);
	return { header, length: frameLength(first.mpeg1, kbps(index), first.rate) };
}

/** Writes the Xing (or Info) tag at `at`, with the frame and byte counts, and the LAME tag after it with the gapless fields. */
function writeTags(
	frame: Uint8Array,
	at: number,
	counts: { frames: number; bytes: number; padding: number },
	gapless: Gapless,
) {
	const view = new DataView(frame.buffer);
	const text = new TextEncoder();
	frame.set(text.encode(gapless.variable ? "Xing" : "Info"), at);
	view.setUint32(at + 4, 3);
	view.setUint32(at + 8, counts.frames);
	view.setUint32(at + 12, counts.bytes);
	frame.set(text.encode("LAME3.100"), at + 16);
	frame[at + 25] = gapless.variable ? 4 : 1;
	frame[at + 37] = gapless.delay >> 4;
	frame[at + 38] = ((gapless.delay & 15) << 4) | (counts.padding >> 8);
	frame[at + 39] = counts.padding & 0xff;
	view.setUint32(at + 44, counts.bytes);
	view.setUint16(at + 50, crc16(frame.subarray(0, at + 50)));
}

/**
 * The stream with a silent Info (or Xing) frame in front, which holds the frame and byte counts and
 * a LAME tag with the encoder delay and the padding, so that decoders such as mpg123 trim the
 * stream to exactly `gapless.samples` samples.
 */
export function withInfoFrame(stream: Uint8Array, gapless: Gapless): Uint8Array {
	const frames = framesOf(stream);
	const first = frames[0];
	if (first === undefined) return stream;
	const side = first.mpeg1 ? (first.mono ? 17 : 32) : first.mono ? 9 : 17;
	const { header, length } = infoHeader(stream, first, side);
	const frame = new Uint8Array(length);
	frame.set(header, 0);
	const perFrame = first.mpeg1 ? 1152 : 576;
	const padding = Math.max(0, frames.length * perFrame - gapless.delay - gapless.samples);
	writeTags(
		frame,
		4 + side,
		{ frames: frames.length, bytes: stream.length + length, padding },
		gapless,
	);
	return joinBytes([frame, stream]);
}
