import type { SampleEncoding } from "../../../shared/pcm-data.ts";
import { readPcm } from "../../../shared/read-pcm.ts";

/** The Sun/NeXT encodings this reads, by their code in the header. */
const ENCODINGS: Record<number, SampleEncoding> = {
	1: "ulaw",
	2: "pcm8",
	3: "pcm16",
	4: "pcm24",
	5: "pcm32",
	6: "float32",
	7: "float64",
	27: "alaw",
};

/** The audio of a Sun/NeXT .au file: its header of big-endian fields, then the samples. */
export function decodeAu(bytes: Uint8Array): { sampleRate: number; channels: Float32Array[] } {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const [start, length, code, sampleRate, channels] = [4, 8, 12, 16, 20].map((at) =>
		view.getUint32(at),
	);
	const encoding = ENCODINGS[code ?? 0];
	if (encoding === undefined || !channels) throw new Error("The .au encoding cannot be read.");
	const end = length === 0xffffffff ? bytes.length : (start ?? 0) + (length ?? 0);
	const samples = bytes.subarray(start, end);
	return {
		sampleRate: sampleRate ?? 0,
		channels: readPcm(samples, { encoding, littleEndian: false, channels }),
	};
}
