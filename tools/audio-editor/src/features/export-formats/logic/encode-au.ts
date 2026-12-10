import { joinBytes } from "../../../shared/join-bytes.ts";
import { pcmData, type SampleEncoding } from "../../../shared/pcm-data.ts";

/** The encodings a Sun/NeXT AU file holds. */
export type AuEncoding = Exclude<SampleEncoding, "pcm8u">;

/** The AU header's code for each encoding. */
const CODES: Record<AuEncoding, number> = {
	ulaw: 1,
	pcm8: 2,
	pcm16: 3,
	pcm24: 4,
	pcm32: 5,
	float32: 6,
	float64: 7,
	alaw: 27,
};

/** The size of the header, which leaves no room for an annotation. */
const HEADER = 24;

/** The channels as a big-endian Sun/NeXT AU file at `rate` Hz. */
export function encodeAu(
	channels: readonly Float32Array[],
	rate: number,
	encoding: AuEncoding,
): Uint8Array {
	const data = pcmData(channels, encoding, false);
	const header = new Uint8Array(HEADER);
	const view = new DataView(header.buffer);
	header.set(new TextEncoder().encode(".snd"), 0);
	view.setUint32(4, HEADER);
	view.setUint32(8, data.bytes.length);
	view.setUint32(12, CODES[encoding]);
	view.setUint32(16, rate);
	view.setUint32(20, channels.length);
	return joinBytes([header, data.bytes]);
}
