import { createEncoder, createMp3Encoder } from "wasm-media-encoders";
import { runEncoder } from "./run-encoder.ts";
import { withInfoFrame } from "./with-info-frame.ts";

/** The MP3 Export options: the bit rate mode, the bit rate in kbps for Constant and Average, and the quality for Preset and Variable. */
export interface Mp3Options {
	mode: "preset" | "variable" | "average" | "constant";
	bitrate: number;
	/** A preset name (insane, extreme, standard or medium) for Preset, a level from 0 (best) to 9 for Variable. */
	quality: string | number;
}

type ConstantRate =
	| 8
	| 16
	| 24
	| 32
	| 40
	| 48
	| 64
	| 80
	| 96
	| 112
	| 128
	| 160
	| 192
	| 224
	| 256
	| 320;
type OutputRate = 8000 | 11025 | 12000 | 16000 | 22050 | 24000 | 32000 | 44100 | 48000;
type Settings = { bitrate: ConstantRate } | { vbrQuality: number };

/** The samples LAME delays the audio by, which the Info frame tells decoders to skip. */
const ENCODER_DELAY = 576;
/** The LAME settings of each preset: a VBR quality, or 320 kbps constant for Insane. */
const PRESETS: Record<string, Settings> = {
	insane: { bitrate: 320 },
	extreme: { vbrQuality: 0 },
	standard: { vbrQuality: 2 },
	medium: { vbrQuality: 4 },
};
/** The typical average bit rate of each VBR quality, 0 to 9, which Average mode picks the nearest of. */
const AVERAGES = [245, 225, 190, 175, 165, 130, 115, 100, 85, 65];

/** The VBR quality whose typical average bit rate is nearest `kbps`. */
function nearestQuality(kbps: number): number {
	const distances = AVERAGES.map((average) => Math.abs(average - kbps));
	return distances.indexOf(Math.min(...distances));
}

/** The encoder settings of the options. */
function settings(options: Mp3Options): Settings {
	if (options.mode === "constant") return { bitrate: options.bitrate as ConstantRate };
	if (options.mode === "average") return { vbrQuality: nearestQuality(options.bitrate) };
	if (options.mode === "variable") return { vbrQuality: Number(options.quality) };
	return PRESETS[String(options.quality)] ?? { vbrQuality: 2 };
}

/**
 * The channels, mono or stereo at an MP3 sample rate, as an MP3 file made with LAME, led by an
 * Info frame so that decoders give back exactly the samples encoded. LAME loads from the URL `wasm`,
 * or without one from the copy inlined in its library.
 */
export async function encodeMp3(
	channels: readonly Float32Array[],
	rate: number,
	options: Mp3Options,
	wasm?: string,
): Promise<Uint8Array> {
	const encoder = await (wasm === undefined
		? createMp3Encoder()
		: createEncoder("audio/mpeg", wasm));
	const chosen = settings(options);
	const layout = {
		sampleRate: rate,
		outputSampleRate: rate as OutputRate,
		channels: channels.length === 1 ? 1 : 2,
	} as const;
	encoder.configure({ ...layout, ...chosen });
	const stream = runEncoder(encoder, channels);
	const gapless = { samples: channels[0]?.length ?? 0, delay: ENCODER_DELAY };
	return withInfoFrame(stream, { ...gapless, variable: !("bitrate" in chosen) });
}
