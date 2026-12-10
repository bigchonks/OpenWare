import { aLawSample } from "./a-law-sample.ts";
import { muLawSample } from "./mu-law-sample.ts";
import type { SampleEncoding } from "./pcm-data.ts";

/** How interleaved samples are stored: their encoding, byte order and channel count. */
export interface PcmLayout {
	encoding: SampleEncoding;
	littleEndian: boolean;
	channels: number;
}

/** Reads the sample at byte `at` as a value from -1 to 1. */
type Read = (view: DataView, at: number, littleEndian: boolean) => number;

function readPcm24(view: DataView, at: number, littleEndian: boolean): number {
	const [low, high] = littleEndian ? [at, at + 2] : [at + 1, at];
	return (view.getInt8(high) * 65536 + view.getUint16(low, littleEndian)) / 2 ** 23;
}

/** A float sample as it is, unless it is not a number or infinite, which reads as silence. */
const finite = (value: number) => (Number.isFinite(value) ? value : 0);

/** Each encoding's bytes per sample and how one is read, scaled as pcmData writes it. */
const READERS: Record<SampleEncoding, [number, Read]> = {
	pcm8u: [1, (view, at) => (view.getUint8(at) - 128) / 2 ** 7],
	pcm8: [1, (view, at) => view.getInt8(at) / 2 ** 7],
	pcm16: [2, (view, at, little) => view.getInt16(at, little) / 2 ** 15],
	pcm24: [3, readPcm24],
	pcm32: [4, (view, at, little) => view.getInt32(at, little) / 2 ** 31],
	float32: [4, (view, at, little) => finite(view.getFloat32(at, little))],
	float64: [8, (view, at, little) => finite(view.getFloat64(at, little))],
	ulaw: [1, (view, at) => muLawSample(view.getUint8(at)) / 2 ** 15],
	alaw: [1, (view, at) => aLawSample(view.getUint8(at)) / 2 ** 15],
};

/** The channels of interleaved samples stored as `layout` says; a last frame cut short is left out. */
export function readPcm(bytes: Uint8Array, layout: PcmLayout): Float32Array[] {
	const [width, read] = READERS[layout.encoding];
	const blockAlign = width * layout.channels;
	const frames = Math.floor(bytes.length / blockAlign);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	return Array.from({ length: layout.channels }, (_, channel) =>
		Float32Array.from({ length: frames }, (_, frame) =>
			read(view, frame * blockAlign + channel * width, layout.littleEndian),
		),
	);
}
