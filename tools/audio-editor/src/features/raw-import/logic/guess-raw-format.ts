import type { SampleEncoding } from "../../../shared/pcm-data.ts";
import { readPcm } from "../../../shared/read-pcm.ts";

/** How headerless data is stored, as the Import Raw Data dialog describes it. */
export interface RawLayout {
	encoding: SampleEncoding;
	/** none, little, big or default; only big is big-endian. */
	byteOrder: string;
	channels: number;
}

/** The layouts the guess tries, most usual first, so that a tie goes to the usual one. */
const CANDIDATES: RawLayout[] = [
	{ encoding: "pcm16", byteOrder: "little", channels: 1 },
	{ encoding: "pcm16", byteOrder: "little", channels: 2 },
	{ encoding: "pcm16", byteOrder: "big", channels: 1 },
	{ encoding: "pcm16", byteOrder: "big", channels: 2 },
	{ encoding: "float32", byteOrder: "little", channels: 1 },
	{ encoding: "float32", byteOrder: "little", channels: 2 },
	{ encoding: "pcm24", byteOrder: "little", channels: 1 },
	{ encoding: "pcm24", byteOrder: "little", channels: 2 },
	{ encoding: "pcm8u", byteOrder: "none", channels: 1 },
	{ encoding: "pcm8u", byteOrder: "none", channels: 2 },
	{ encoding: "ulaw", byteOrder: "none", channels: 1 },
	{ encoding: "alaw", byteOrder: "none", channels: 1 },
];
/** The bytes the guess looks at, from the start of the data. */
const SAMPLE_BYTES = 1 << 16;

/** The sum of the steps between neighbouring samples, and of the samples' levels. */
function stepsAndLevel(samples: Float32Array): [number, number] {
	let steps = 0;
	let level = 0;
	for (let i = 1; i < samples.length; i++) {
		steps += Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0));
		level += Math.abs(samples[i] ?? 0);
	}
	return [steps, level];
}

/**
 * How rough the data reads in `layout`: the mean step between neighbouring samples against the
 * mean level, which audio keeps small; data that is not audio in a layout reads as noise, and
 * values no audio has, as with floats out of range, rule the layout out.
 */
function roughness(bytes: Uint8Array, layout: RawLayout): number {
	const channels = readPcm(bytes, { ...layout, littleEndian: layout.byteOrder !== "big" });
	if (channels.some((samples) => samples.some((value) => Math.abs(value) > 1)))
		return Number.POSITIVE_INFINITY;
	const [steps, level] = channels
		.map(stepsAndLevel)
		.reduce(([s, l], [a, b]) => [s + a, l + b], [0, 0]);
	return level === 0 ? Number.POSITIVE_INFINITY : steps / level;
}

/** A guess at how headerless audio data is stored: the layout in which its start reads smoothest, as audio does. */
export function guessRawFormat(bytes: Uint8Array): RawLayout {
	const start = bytes.subarray(0, SAMPLE_BYTES);
	const scores = CANDIDATES.map((layout) => roughness(start, layout));
	const best = scores.indexOf(Math.min(...scores));
	return CANDIDATES[Math.max(0, best)] ?? (CANDIDATES[0] as RawLayout);
}
