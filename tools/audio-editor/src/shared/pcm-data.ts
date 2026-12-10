import { aLaw } from "./a-law.ts";
import { muLaw } from "./mu-law.ts";

/** How a file stores each sample, named as decodeAudio names it. */
export type SampleEncoding =
	| "pcm8u"
	| "pcm8"
	| "pcm16"
	| "pcm24"
	| "pcm32"
	| "float32"
	| "float64"
	| "ulaw"
	| "alaw";

/** Writes one sample, from -1 to 1, at byte `at`. */
type Write = (view: DataView, at: number, sample: number, littleEndian: boolean) => void;

/** `sample` scaled to a signed integer of `scale` steps on each side, clipped to the range it can hold. */
const toInteger = (sample: number, scale: number) =>
	Math.max(-scale, Math.min(scale - 1, Math.round(sample * scale)));

function writePcm24(view: DataView, at: number, sample: number, littleEndian: boolean): void {
	const value = toInteger(sample, 2 ** 23);
	const [low, high] = littleEndian ? [at, at + 2] : [at + 1, at];
	view.setUint16(low, value & 0xffff, littleEndian);
	view.setInt8(high, value >> 16);
}

/** Each encoding's bytes per sample and how it writes one. */
const WRITERS: Record<SampleEncoding, [number, Write]> = {
	pcm8u: [1, (view, at, s) => view.setUint8(at, toInteger(s, 2 ** 7) + 128)],
	pcm8: [1, (view, at, s) => view.setInt8(at, toInteger(s, 2 ** 7))],
	pcm16: [2, (view, at, s, little) => view.setInt16(at, toInteger(s, 2 ** 15), little)],
	pcm24: [3, writePcm24],
	pcm32: [4, (view, at, s, little) => view.setInt32(at, toInteger(s, 2 ** 31), little)],
	float32: [4, (view, at, s, little) => view.setFloat32(at, s, little)],
	float64: [8, (view, at, s, little) => view.setFloat64(at, s, little)],
	ulaw: [1, (view, at, s) => view.setUint8(at, muLaw(toInteger(s, 2 ** 15)))],
	alaw: [1, (view, at, s) => view.setUint8(at, aLaw(toInteger(s, 2 ** 15)))],
};

/** The channels interleaved as samples of `encoding`, with the bytes each sample takes. */
export function pcmData(
	channels: readonly Float32Array[],
	encoding: SampleEncoding,
	littleEndian: boolean,
): { bytes: Uint8Array; width: number } {
	const [width, write] = WRITERS[encoding];
	const frames = channels[0]?.length ?? 0;
	const blockAlign = width * channels.length;
	const bytes = new Uint8Array(frames * blockAlign);
	const view = new DataView(bytes.buffer);
	channels.forEach((samples, channel) => {
		for (let frame = 0; frame < frames; frame++) {
			write(view, frame * blockAlign + channel * width, samples[frame] ?? 0, littleEndian);
		}
	});
	return { bytes, width };
}
