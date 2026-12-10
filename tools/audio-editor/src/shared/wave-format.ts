import { pcmData, type SampleEncoding } from "./pcm-data.ts";

/** The WAVE format tag of each encoding: 1 for PCM, 3 for IEEE float, 6 for A-law and 7 for μ-law. */
const TAGS: Record<SampleEncoding, number> = {
	pcm8u: 1,
	pcm8: 1,
	pcm16: 1,
	pcm24: 1,
	pcm32: 1,
	float32: 3,
	float64: 3,
	ulaw: 7,
	alaw: 6,
};

/** What WAV and Wave64 files hold: the fmt chunk's body, the interleaved samples, and the frame count. */
export interface WaveParts {
	/** 16 bytes for PCM, and 18 with the cbSize field for the other formats, which also need a fact chunk. */
	format: Uint8Array;
	samples: Uint8Array;
	frames: number;
}

/** The channels as the parts of a WAVE file at `rate` Hz with samples of `encoding`, little-endian. */
export function waveFormat(
	channels: readonly Float32Array[],
	rate: number,
	encoding: SampleEncoding,
): WaveParts {
	const { bytes, width } = pcmData(channels, encoding, true);
	const tag = TAGS[encoding];
	const format = new Uint8Array(tag === 1 ? 16 : 18);
	const view = new DataView(format.buffer);
	const blockAlign = width * channels.length;
	view.setUint16(0, tag, true);
	view.setUint16(2, channels.length, true);
	view.setUint32(4, rate, true);
	view.setUint32(8, rate * blockAlign, true);
	view.setUint16(12, blockAlign, true);
	view.setUint16(14, width * 8, true);
	return { format, samples: bytes, frames: channels[0]?.length ?? 0 };
}
