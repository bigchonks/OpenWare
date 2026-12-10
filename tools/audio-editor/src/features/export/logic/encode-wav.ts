import type { SampleEncoding } from "../../../shared/pcm-data.ts";
import { waveFormat } from "../../../shared/wave-format.ts";

/** The encodings a WAV file can hold. */
export type Encoding = Exclude<SampleEncoding, "pcm8">;

function writeText(view: DataView, at: number, text: string): void {
	for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
}

/** The channels as a WAV file at `rate` Hz; formats other than PCM carry the cbSize field and a fact chunk. */
export function encodeWav(
	channels: readonly Float32Array[],
	rate: number,
	encoding: Encoding,
): Uint8Array {
	const { format, samples, frames } = waveFormat(channels, rate, encoding);
	const factSize = format.length === 16 ? 0 : 12;
	const dataAt = 20 + format.length + factSize + 8;
	const bytes = new Uint8Array(dataAt + samples.length + (samples.length % 2));
	const view = new DataView(bytes.buffer);
	writeText(view, 0, "RIFF");
	view.setUint32(4, bytes.length - 8, true);
	writeText(view, 8, "WAVEfmt ");
	view.setUint32(16, format.length, true);
	bytes.set(format, 20);
	if (factSize > 0) {
		writeText(view, 20 + format.length, "fact");
		view.setUint32(24 + format.length, 4, true);
		view.setUint32(28 + format.length, frames, true);
	}
	writeText(view, dataAt - 8, "data");
	view.setUint32(dataAt - 4, samples.length, true);
	bytes.set(samples, dataAt);
	return bytes;
}
