import { joinBytes } from "../../../shared/join-bytes.ts";
import { pcmData, type SampleEncoding } from "../../../shared/pcm-data.ts";

/** The encodings an AIFF file holds: integers in plain AIFF, floats in AIFF-C. */
export type AiffEncoding = Extract<
	SampleEncoding,
	"pcm8" | "pcm16" | "pcm24" | "pcm32" | "float32" | "float64"
>;

/** The AIFF-C compression type of each float encoding. */
const FLOAT_TYPES: Partial<Record<AiffEncoding, string>> = { float32: "fl32", float64: "fl64" };

/** The AIFF-C version stamp of May 1990, which every AIFF-C file carries. */
const AIFC_VERSION = 0xa2805140;

const ascii = (text: string) => new TextEncoder().encode(text);

/** A chunk: its four-character id, its big-endian size and its body, padded to an even length. */
function chunk(id: string, body: Uint8Array): Uint8Array {
	const bytes = new Uint8Array(8 + body.length + (body.length % 2));
	bytes.set(ascii(id), 0);
	new DataView(bytes.buffer).setUint32(4, body.length);
	bytes.set(body, 8);
	return bytes;
}

/** `rate` as the IEEE 754 80-bit extended float that AIFF stores sample rates in. */
function extended(rate: number): Uint8Array {
	const bytes = new Uint8Array(10);
	const view = new DataView(bytes.buffer);
	const exponent = Math.floor(Math.log2(rate));
	view.setUint16(0, exponent + 16383);
	view.setUint32(2, rate * 2 ** (31 - exponent));
	return bytes;
}

interface Layout {
	channels: number;
	frames: number;
	rate: number;
	encoding: AiffEncoding;
}

/** The COMM chunk: channels, frames, bits per sample and rate, then for AIFF-C the compression. */
function common(layout: Layout, width: number): Uint8Array {
	const compression = FLOAT_TYPES[layout.encoding];
	const body = new Uint8Array(compression === undefined ? 18 : 24);
	const view = new DataView(body.buffer);
	view.setInt16(0, layout.channels);
	view.setUint32(2, layout.frames);
	view.setInt16(6, width * 8);
	body.set(extended(layout.rate), 8);
	if (compression !== undefined) body.set(ascii(compression), 18);
	return chunk("COMM", body);
}

/** The SSND chunk: no offset or block size, then the samples. */
function soundData(samples: Uint8Array): Uint8Array {
	const body = new Uint8Array(8 + samples.length);
	body.set(samples, 8);
	return chunk("SSND", body);
}

function versionChunk(): Uint8Array {
	const body = new Uint8Array(4);
	new DataView(body.buffer).setUint32(0, AIFC_VERSION);
	return chunk("FVER", body);
}

/** The channels as a big-endian AIFF file at `rate` Hz, or AIFF-C for float samples. */
export function encodeAiff(
	channels: readonly Float32Array[],
	rate: number,
	encoding: AiffEncoding,
): Uint8Array {
	const data = pcmData(channels, encoding, false);
	const frames = channels[0]?.length ?? 0;
	const float = FLOAT_TYPES[encoding] !== undefined;
	const layout = { channels: channels.length, frames, rate, encoding };
	const parts = [
		...(float ? [versionChunk()] : []),
		common(layout, data.width),
		soundData(data.bytes),
	];
	return chunk("FORM", joinBytes([ascii(float ? "AIFC" : "AIFF"), ...parts]));
}
