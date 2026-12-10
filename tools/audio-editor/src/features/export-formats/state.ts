import { pcmData, type SampleEncoding } from "../../shared/pcm-data.ts";
import { type AiffEncoding, encodeAiff } from "./logic/encode-aiff.ts";
import { type AuEncoding, encodeAu } from "./logic/encode-au.ts";
import { encodeFlac } from "./logic/encode-flac.ts";
import { encodeMp3, type Mp3Options } from "./logic/encode-mp3.ts";
import { encodeOpus } from "./logic/encode-opus.ts";
import { encodeVorbis } from "./logic/encode-vorbis.ts";
import { encodeW64, type W64Encoding } from "./logic/encode-w64.ts";

/** What the Export Audio dialog sets for the format, named as the session's save options. */
export interface FormatSettings {
	/** wav, or aiff, w64, au or raw for Other uncompressed files, or flac, mp3, ogg or opus. */
	format: string;
	encoding: string;
	/** The rate chosen in the dialog, in Hz. */
	rate: number;
	/** MP3's Bit Rate Mode: preset, variable, average or constant. */
	bitrateMode: string;
	/** The bit rate in kbps, for MP3 at Constant or Average, and for Opus. */
	bitrate: number;
	/** The Quality control: Ogg Vorbis 0 to 10, MP3 Variable 0 to 9, MP3 Preset a preset's name. */
	quality?: number | string;
	/** FLAC's level, 0 to 8, and bit depth, 16 or 24. */
	level: number;
	bitDepth: number;
}

/** How a format writes the mix: its extension, the rate the mix is made at, and the encoding. */
export interface FormatEncoder {
	extension: string;
	rate: number;
	encode: (channels: readonly Float32Array[], rate: number) => Uint8Array | Promise<Uint8Array>;
}

/** Each uncompressed header's name and the encodings it holds. */
export const HEADERS: Record<string, { name: string; encodings: SampleEncoding[] }> = {
	aiff: {
		name: "AIFF (Apple/SGI)",
		encodings: ["pcm16", "pcm24", "pcm32", "pcm8", "float32", "float64"],
	},
	wav: {
		name: "WAV (Microsoft)",
		encodings: ["pcm16", "pcm24", "pcm32", "pcm8u", "float32", "float64", "ulaw", "alaw"],
	},
	w64: {
		name: "WAV (Microsoft) 64",
		encodings: ["pcm16", "pcm24", "pcm32", "pcm8u", "float32", "float64", "ulaw", "alaw"],
	},
	au: {
		name: "AU (Sun/NeXT)",
		encodings: ["pcm16", "pcm24", "pcm32", "pcm8", "float32", "float64", "ulaw", "alaw"],
	},
	raw: {
		name: "RAW (header-less)",
		encodings: ["pcm16", "pcm24", "pcm32", "pcm8", "pcm8u", "float32", "float64", "ulaw", "alaw"],
	},
};

/** The bit rates MP3 offers at Constant and Average, in kbps. */
export const MP3_BITRATES = [320, 256, 224, 192, 160, 128, 112, 96, 80, 64, 48, 40, 32, 24, 16, 8];
/** MP3's presets, best first. */
export const MP3_PRESETS = ["insane", "extreme", "standard", "medium"];
/** The sample rates MP3 holds. */
const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
/** Opus's bit rates in kbps, from the least to the most it takes. */
export const OPUS_BITRATES = [6, 8, 16, 24, 32, 40, 48, 64, 80, 96, 128, 160, 192, 256];
/** The rate Opus always codes at. */
const OPUS_RATE = 48000;

/** Fails with `message` unless `ok`. */
function refuseUnless(ok: boolean, message: string): void {
	if (!ok) throw new Error(message);
}

const isWhole = (value: unknown, low: number, high: number) =>
	Number.isInteger(value) && Number(value) >= low && Number(value) <= high;

/** The encoder of an uncompressed header, refusing an encoding it does not hold. */
function uncompressed(settings: FormatSettings): FormatEncoder {
	const header = HEADERS[settings.format];
	const encoding = settings.encoding as SampleEncoding;
	refuseUnless(
		header?.encodings.includes(encoding) === true,
		`${header?.name} cannot hold ${settings.encoding} samples.`,
	);
	const encoders: Record<string, FormatEncoder["encode"]> = {
		aiff: (channels, rate) => encodeAiff(channels, rate, encoding as AiffEncoding),
		w64: (channels, rate) => encodeW64(channels, rate, encoding as W64Encoding),
		au: (channels, rate) => encodeAu(channels, rate, encoding as AuEncoding),
		raw: (channels) => pcmData(channels, encoding, true).bytes,
	};
	const encode = encoders[settings.format] ?? encoders.raw;
	return {
		extension: settings.format,
		rate: settings.rate,
		encode: encode as FormatEncoder["encode"],
	};
}

function flacEncoder(settings: FormatSettings): FormatEncoder {
	const { level, bitDepth } = settings;
	refuseUnless(isWhole(level, 0, 8), "Level must be a whole number from 0 to 8.");
	refuseUnless(bitDepth === 16 || bitDepth === 24, "Bit Depth must be 16 or 24 bit.");
	return {
		extension: "flac",
		rate: settings.rate,
		encode: (channels, rate) => encodeFlac(channels, rate, { level, bitDepth }),
	};
}

/** The MP3 options of the settings, refusing a mode or quality MP3 does not offer. */
function mp3Options(settings: FormatSettings): Mp3Options {
	const mode = settings.bitrateMode as Mp3Options["mode"];
	refuseUnless(
		["preset", "variable", "average", "constant"].includes(mode),
		"Bit Rate Mode must be Preset, Variable, Average or Constant.",
	);
	if (mode === "constant" || mode === "average") {
		refuseUnless(
			MP3_BITRATES.includes(settings.bitrate),
			"Choose a bit rate from 8 to 320 kbps that MP3 offers.",
		);
		return { mode, bitrate: settings.bitrate, quality: 0 };
	}
	const quality = settings.quality ?? (mode === "preset" ? "standard" : 2);
	if (mode === "variable")
		refuseUnless(isWhole(quality, 0, 9), "Quality must be a whole number from 0 to 9.");
	else
		refuseUnless(
			MP3_PRESETS.includes(String(quality)),
			"Quality must be Insane, Extreme, Standard or Medium.",
		);
	return { mode, bitrate: settings.bitrate, quality };
}

/** The MP3 sample rate nearest `rate`. */
function mp3Rate(rate: number): number {
	const distances = MP3_RATES.map((option) => Math.abs(option - rate));
	return MP3_RATES[distances.indexOf(Math.min(...distances))] ?? 44100;
}

/** Where the interface serves the MP3 and Vorbis encoders, which its content policy lets it load; the headless session has none, and they load the copies inlined in their library. */
let encoderFiles: { mp3?: string; ogg?: string } = {};
/** Has the MP3 and Vorbis encoders load from the URLs of their WebAssembly files. */
export function serveEncodersFrom(files: { mp3: string; ogg: string }): void {
	encoderFiles = files;
}

function mp3Encoder(settings: FormatSettings): FormatEncoder {
	const options = mp3Options(settings);
	return {
		extension: "mp3",
		rate: mp3Rate(settings.rate),
		encode: (channels, rate) => encodeMp3(channels, rate, options, encoderFiles.mp3),
	};
}

function vorbisEncoder(settings: FormatSettings): FormatEncoder {
	const quality = settings.quality ?? 5;
	refuseUnless(
		typeof quality === "number" && quality >= 0 && quality <= 10,
		"Quality must be from 0 to 10.",
	);
	return {
		extension: "ogg",
		rate: settings.rate,
		encode: (channels, rate) => encodeVorbis(channels, rate, Number(quality), encoderFiles.ogg),
	};
}

function opusEncoder(settings: FormatSettings): FormatEncoder {
	const { bitrate } = settings;
	refuseUnless(
		typeof bitrate === "number" && bitrate >= 6 && bitrate <= 256,
		"Bit Rate must be from 6 to 256 kbps.",
	);
	const inputRate = settings.rate;
	return {
		extension: "opus",
		rate: OPUS_RATE,
		encode: (channels) => encodeOpus(channels, { bitrate, inputRate, comments: [] }),
	};
}

const ENCODERS: Record<string, (settings: FormatSettings) => FormatEncoder> = {
	aiff: uncompressed,
	w64: uncompressed,
	au: uncompressed,
	raw: uncompressed,
	flac: flacEncoder,
	mp3: mp3Encoder,
	ogg: vorbisEncoder,
	opus: opusEncoder,
};

/** The encoder of the chosen format, or undefined for WAV, which Export writes itself; refuses options the format does not take. */
export function formatEncoder(settings: FormatSettings): FormatEncoder | undefined {
	return ENCODERS[settings.format]?.(settings);
}
