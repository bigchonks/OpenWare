import { joinBytes } from "../../../shared/join-bytes.ts";
import type { SampleEncoding } from "../../../shared/pcm-data.ts";
import { waveFormat } from "../../../shared/wave-format.ts";

/** The encodings a Wave64 file holds: those of WAV. */
export type W64Encoding = Exclude<SampleEncoding, "pcm8">;

/** The last twelve bytes of the GUIDs of the wave, fmt, fact and data chunks, after their names. */
const WAVE_GUID_TAIL = [0xf3, 0xac, 0xd3, 0x11, 0x8c, 0xd1, 0x00, 0xc0, 0x4f, 0x8e, 0xdb, 0x8a];
/** The last twelve bytes of the riff GUID that starts the file. */
const RIFF_GUID_TAIL = [0x2e, 0x91, 0xcf, 0x11, 0xa5, 0xd6, 0x28, 0xdb, 0x04, 0xc1, 0x00, 0x00];

/** A GUID: the four letters of a name, then the tail every GUID of its kind shares. */
const guid = (name: string, tail: readonly number[]) =>
	Uint8Array.from([...new TextEncoder().encode(name), ...tail]);

/** A chunk: its GUID, its size counting the 24-byte header, its body, then zeros to a multiple of 8 bytes. */
function chunk(id: Uint8Array, body: Uint8Array): Uint8Array {
	const size = 24 + body.length;
	const bytes = new Uint8Array(Math.ceil(size / 8) * 8);
	bytes.set(id, 0);
	new DataView(bytes.buffer).setBigUint64(16, BigInt(size), true);
	bytes.set(body, 24);
	return bytes;
}

/** The frame count that formats other than PCM keep in a fact chunk. */
function factChunk(frames: number): Uint8Array {
	const body = new Uint8Array(8);
	new DataView(body.buffer).setBigUint64(0, BigInt(frames), true);
	return chunk(guid("fact", WAVE_GUID_TAIL), body);
}

/** The channels as a Sony Wave64 file at `rate` Hz: WAV with 64-bit sizes, for files over 4 GB. */
export function encodeW64(
	channels: readonly Float32Array[],
	rate: number,
	encoding: W64Encoding,
): Uint8Array {
	const { format, samples, frames } = waveFormat(channels, rate, encoding);
	const body = joinBytes([
		guid("wave", WAVE_GUID_TAIL),
		chunk(guid("fmt ", WAVE_GUID_TAIL), format),
		...(format.length === 16 ? [] : [factChunk(frames)]),
		chunk(guid("data", WAVE_GUID_TAIL), samples),
	]);
	return chunk(guid("riff", RIFF_GUID_TAIL), body);
}
