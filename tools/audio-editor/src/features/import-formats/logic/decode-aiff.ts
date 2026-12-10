import { iffChunks } from "../../../shared/iff-chunks.ts";
import type { SampleEncoding } from "../../../shared/pcm-data.ts";
import { type PcmLayout, readPcm } from "../../../shared/read-pcm.ts";

/** The signed big-endian integer encodings of plain AIFF, by bits per sample. */
const INTEGERS: Record<number, SampleEncoding> = {
	8: "pcm8",
	16: "pcm16",
	24: "pcm24",
	32: "pcm32",
};

/** The AIFF-C compression types this reads, other than NONE: the encoding and whether it is little-endian. */
const COMPRESSIONS: Record<string, [SampleEncoding, boolean]> = {
	sowt: ["pcm16", true],
	fl32: ["float32", false],
	FL32: ["float32", false],
	fl64: ["float64", false],
	FL64: ["float64", false],
	ulaw: ["ulaw", false],
	ULAW: ["ulaw", false],
	alaw: ["alaw", false],
	ALAW: ["alaw", false],
	"raw ": ["pcm8u", false],
};

const text = (view: DataView, at: number, length: number) =>
	new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at, length));

/** The IEEE 754 80-bit extended float at `at`, as AIFF stores the sample rate. */
function extended(view: DataView, at: number): number {
	const exponent = (view.getUint16(at) & 0x7fff) - 16383;
	const mantissa = view.getUint32(at + 2) * 2 ** 32 + view.getUint32(at + 6);
	return Math.round(mantissa * 2 ** (exponent - 63));
}

/** How the samples are stored, from the COMM chunk at `at` and, in AIFF-C, its compression type. */
function layoutOf(view: DataView, at: number, compressed: boolean): PcmLayout {
	const channels = view.getInt16(at);
	const bits = view.getInt16(at + 6);
	const type = compressed ? text(view, at + 18, 4) : "NONE";
	const [encoding, littleEndian] =
		type === "NONE" ? [INTEGERS[Math.ceil(bits / 8) * 8], false] : (COMPRESSIONS[type] ?? []);
	if (encoding === undefined || channels < 1)
		throw new Error(`AIFF samples of type ${type} cannot be read.`);
	return { encoding, littleEndian: littleEndian ?? false, channels };
}

/** The audio of an AIFF or AIFF-C file of integer, float, μ-law or A-law samples. */
export function decodeAiff(bytes: Uint8Array): { sampleRate: number; channels: Float32Array[] } {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const chunks = iffChunks(view, false);
	const [common, commonLength] = chunks.get("COMM") ?? [0, 0];
	const [sound, soundLength] = chunks.get("SSND") ?? [0, 0];
	const compressed = text(view, 8, 4) === "AIFC";
	if (commonLength < (compressed ? 22 : 18) || soundLength < 8)
		throw new Error("The AIFF file has no sound.");
	const layout = layoutOf(view, common, compressed);
	const frames = view.getUint32(common + 2);
	const start = sound + 8 + view.getUint32(sound);
	const channels = readPcm(bytes.subarray(start, sound + soundLength), layout).map((samples) =>
		samples.subarray(0, frames),
	);
	return { sampleRate: extended(view, common + 8), channels };
}
