import { FLACDecoder } from "@wasm-audio-decoders/flac";
import { OggVorbisDecoder } from "@wasm-audio-decoders/ogg-vorbis";
import { MPEGDecoder } from "mpg123-decoder";
import { OggOpusDecoder } from "ogg-opus-decoder";

export type AudioFormat = "wav" | "aiff" | "flac" | "mp3" | "ogg-vorbis" | "ogg-opus";

/** Decoded audio: one Float32Array per channel, samples from -1 to 1. */
export interface Audio {
	format: AudioFormat;
	sampleRate: number;
	channels: Float32Array[];
	/** How WAV and AIFF samples were stored, such as pcm16, pcm24, float32, ulaw. */
	encoding?: string;
}

const ascii = (bytes: Uint8Array, at: number, length: number): string =>
	String.fromCharCode(...bytes.subarray(at, at + length));

function isMpeg(bytes: Uint8Array): boolean {
	if (ascii(bytes, 0, 3) === "ID3") return true;
	return bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0;
}

/** The format of an audio file, told from its first bytes, or undefined when it is not audio. */
export function detectFormat(bytes: Uint8Array): AudioFormat | undefined {
	const head = ascii(bytes, 0, 4);
	if (head === "RIFF" && ascii(bytes, 8, 4) === "WAVE") return "wav";
	if (head === "FORM" && ["AIFF", "AIFC"].includes(ascii(bytes, 8, 4))) return "aiff";
	if (head === "fLaC") return "flac";
	if (head === "OggS") {
		const page = ascii(bytes, 0, 120);
		if (page.includes("OpusHead")) return "ogg-opus";
		if (page.includes("vorbis")) return "ogg-vorbis";
		return undefined;
	}
	return isMpeg(bytes) ? "mp3" : undefined;
}

interface Chunk {
	id: string;
	body: Uint8Array;
}

/** The chunks of a RIFF (little-endian) or IFF (big-endian) file after its 12-byte header. */
export function chunks(bytes: Uint8Array, littleEndian: boolean): Chunk[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const found: Chunk[] = [];
	let at = 12;
	while (at + 8 <= bytes.length) {
		const size = view.getUint32(at + 4, littleEndian);
		found.push({ id: ascii(bytes, at, 4), body: bytes.subarray(at + 8, at + 8 + size) });
		at += 8 + size + (size % 2);
	}
	return found;
}

function ulaw(byte: number): number {
	const u = ~byte & 0xff;
	const magnitude = ((((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4)) - 0x84;
	return (u & 0x80 ? -magnitude : magnitude) / 32768;
}

function alaw(byte: number): number {
	const a = byte ^ 0x55;
	const exponent = (a & 0x70) >> 4;
	let magnitude = (a & 0x0f) << 4;
	magnitude = exponent === 0 ? magnitude + 8 : (magnitude + 0x108) << (exponent - 1);
	return (a & 0x80 ? magnitude : -magnitude) / 32768;
}

type SampleReader = (view: DataView, at: number) => number;

function pcmReader(encoding: string, littleEndian: boolean): [SampleReader, number] {
	switch (encoding) {
		case "pcm8u":
			return [(view, at) => (view.getUint8(at) - 128) / 128, 1];
		case "pcm8":
			return [(view, at) => view.getInt8(at) / 128, 1];
		case "pcm16":
			return [(view, at) => view.getInt16(at, littleEndian) / 32768, 2];
		case "pcm24":
			return [
				(view, at) => {
					const [b0, b1, b2] = littleEndian
						? [view.getUint8(at), view.getUint8(at + 1), view.getInt8(at + 2)]
						: [view.getUint8(at + 2), view.getUint8(at + 1), view.getInt8(at)];
					return ((b2 << 16) | (b1 << 8) | b0) / 8388608;
				},
				3,
			];
		case "pcm32":
			return [(view, at) => view.getInt32(at, littleEndian) / 2147483648, 4];
		case "float32":
			return [(view, at) => view.getFloat32(at, littleEndian), 4];
		case "float64":
			return [(view, at) => view.getFloat64(at, littleEndian), 8];
		case "ulaw":
			return [(view, at) => ulaw(view.getUint8(at)), 1];
		case "alaw":
			return [(view, at) => alaw(view.getUint8(at)), 1];
		default:
			throw new Error(`unsupported sample encoding ${encoding}`);
	}
}

function deinterleave(
	data: Uint8Array,
	channelCount: number,
	encoding: string,
	littleEndian: boolean,
): Float32Array[] {
	if (channelCount < 1) throw new Error(`the file says it has ${channelCount} channels`);
	const [read, width] = pcmReader(encoding, littleEndian);
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const frames = Math.floor(data.length / (width * channelCount));
	const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
	for (let frame = 0; frame < frames; frame++) {
		for (let channel = 0; channel < channelCount; channel++) {
			(channels[channel] as Float32Array)[frame] = read(
				view,
				(frame * channelCount + channel) * width,
			);
		}
	}
	return channels;
}

/** The sample rate a file's header gives, refused when no length in seconds can come from it. */
function headerRate(rate: number): number {
	if (!Number.isFinite(rate) || rate < 1) throw new Error(`the file says its rate is ${rate} Hz`);
	return rate;
}

function wavEncoding(format: number, bits: number): string {
	if (format === 1) return bits === 8 ? "pcm8u" : `pcm${bits}`;
	if (format === 3) return `float${bits}`;
	if (format === 6) return "alaw";
	if (format === 7) return "ulaw";
	throw new Error(`unsupported WAV format tag ${format}`);
}

function decodeWav(bytes: Uint8Array): Audio {
	const parts = chunks(bytes, true);
	const fmt = parts.find((chunk) => chunk.id === "fmt ")?.body;
	const data = parts.find((chunk) => chunk.id === "data")?.body;
	if (fmt === undefined || data === undefined) throw new Error("WAV file without fmt or data");
	const view = new DataView(fmt.buffer, fmt.byteOffset, fmt.byteLength);
	let format = view.getUint16(0, true);
	const bits = view.getUint16(14, true);
	if (format === 0xfffe) format = view.getUint16(24, true);
	const encoding = wavEncoding(format, bits);
	return {
		format: "wav",
		sampleRate: headerRate(view.getUint32(4, true)),
		channels: deinterleave(data, view.getUint16(2, true), encoding, true),
		encoding,
	};
}

/** An IEEE 754 80-bit extended float, as AIFF stores its sample rate. */
function extended(bytes: Uint8Array): number {
	const view = new DataView(bytes.buffer, bytes.byteOffset, 10);
	const exponent = view.getUint16(0) & 0x7fff;
	const mantissa = view.getUint32(2) * 2 ** 32 + view.getUint32(6);
	return mantissa * 2 ** (exponent - 16383 - 63);
}

function decodeAiff(bytes: Uint8Array): Audio {
	const parts = chunks(bytes, false);
	const comm = parts.find((chunk) => chunk.id === "COMM")?.body;
	const ssnd = parts.find((chunk) => chunk.id === "SSND")?.body;
	if (comm === undefined || ssnd === undefined) throw new Error("AIFF file without COMM or SSND");
	const view = new DataView(comm.buffer, comm.byteOffset, comm.byteLength);
	const bits = view.getInt16(6);
	const compression = comm.length >= 22 ? ascii(comm, 18, 4) : "NONE";
	const littleEndian = compression === "sowt";
	const float = compression.toLowerCase() === "fl32" || compression.toLowerCase() === "fl64";
	const encoding = float ? `float${bits}` : bits === 8 ? "pcm8" : `pcm${bits}`;
	const offset = new DataView(ssnd.buffer, ssnd.byteOffset).getUint32(0);
	return {
		format: "aiff",
		sampleRate: headerRate(extended(comm.subarray(8, 18))),
		channels: deinterleave(ssnd.subarray(8 + offset), view.getInt16(0), encoding, littleEndian),
		encoding,
	};
}

interface Decoder {
	ready: Promise<void>;
	free: () => void;
}

async function withDecoder<D extends Decoder, T>(
	decoder: D,
	run: (decoder: D) => Promise<T> | T,
): Promise<T> {
	await decoder.ready;
	try {
		return await run(decoder);
	} finally {
		decoder.free();
	}
}

async function decodeCompressed(bytes: Uint8Array, format: AudioFormat): Promise<Audio> {
	const decoded =
		format === "flac"
			? await withDecoder(new FLACDecoder(), (decoder) => decoder.decodeFile(bytes))
			: format === "ogg-vorbis"
				? await withDecoder(new OggVorbisDecoder(), (decoder) => decoder.decodeFile(bytes))
				: format === "ogg-opus"
					? await withDecoder(new OggOpusDecoder(), (decoder) => decoder.decodeFile(bytes))
					: await withDecoder(new MPEGDecoder(), (decoder) => decoder.decode(bytes));
	return { format, sampleRate: decoded.sampleRate, channels: decoded.channelData };
}

/** Decodes a WAV, AIFF, FLAC, MP3, Ogg Vorbis or Ogg Opus file. */
export async function decodeAudio(bytes: Uint8Array): Promise<Audio> {
	const format = detectFormat(bytes);
	if (format === undefined) throw new Error("not an audio file this helper can read");
	if (format === "wav") return decodeWav(bytes);
	if (format === "aiff") return decodeAiff(bytes);
	return decodeCompressed(bytes, format);
}
