import { iffChunks } from "../../../shared/iff-chunks.ts";
import type { SampleEncoding } from "../../../shared/pcm-data.ts";
import { readPcm } from "../../../shared/read-pcm.ts";

/** Decoded audio: its sample rate and one array of samples per channel. */
interface Decoded {
	sampleRate: number;
	channels: Float32Array[];
}

const text = (view: DataView, at: number, length: number) =>
	new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at, length));

/** WAVE_FORMAT_EXTENSIBLE, whose sub-format names the encoding in its first two bytes. */
const EXTENSIBLE = 0xfffe;

/** The encoding of a format tag (1 PCM, 3 IEEE float, 6 A-law, 7 μ-law) at `bits` per sample; undefined for any other. */
function encodingOf(tag: number, bits: number): SampleEncoding | undefined {
	const pcm: Record<number, SampleEncoding> = { 8: "pcm8u", 16: "pcm16", 24: "pcm24", 32: "pcm32" };
	const float: Record<number, SampleEncoding> = { 32: "float32", 64: "float64" };
	const byTag: Record<number, Record<number, SampleEncoding>> = {
		1: pcm,
		3: float,
		6: { 8: "alaw" },
		7: { 8: "ulaw" },
	};
	return byTag[tag]?.[bits];
}

/** The format tag of the fmt chunk at `at`, read from the sub-format of an extensible one. */
function formatTag(view: DataView, at: number, length: number): number {
	const tag = view.getUint16(at, true);
	return tag === EXTENSIBLE && length >= 26 ? view.getUint16(at + 24, true) : tag;
}

/**
 * The audio of a WAV file of PCM, float, A-law or μ-law samples, each scaled as the WAV encoder
 * writes it, so that 16-bit audio passes through unchanged; undefined for any other file.
 */
export function decodeWav(bytes: Uint8Array): Decoded | undefined {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (bytes.length < 12 || text(view, 0, 4) !== "RIFF" || text(view, 8, 4) !== "WAVE")
		return undefined;
	const chunks = iffChunks(view, true);
	const [fmt, fmtLength] = chunks.get("fmt ") ?? [0, 0];
	const data = chunks.get("data");
	if (fmtLength < 16 || data === undefined) return undefined;
	const channels = view.getUint16(fmt + 2, true);
	const encoding = encodingOf(formatTag(view, fmt, fmtLength), view.getUint16(fmt + 14, true));
	if (encoding === undefined || channels === 0) return undefined;
	const samples = bytes.subarray(data[0], data[0] + data[1]);
	return {
		sampleRate: view.getUint32(fmt + 4, true),
		channels: readPcm(samples, { encoding, littleEndian: true, channels }),
	};
}
