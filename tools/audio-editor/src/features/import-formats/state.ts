import type { HeadlessFile } from "@openware/tool-sdk/headless";
import type { DecodedAudio, Decoding } from "../../model/session-parts.ts";
import { decodeAiff } from "./logic/decode-aiff.ts";
import { decodeAu } from "./logic/decode-au.ts";
import { decodeFlac } from "./logic/decode-flac.ts";
import { decodeMp3 } from "./logic/decode-mp3.ts";
import { decodeOpus } from "./logic/decode-opus.ts";
import { decodeVorbis } from "./logic/decode-vorbis.ts";
import { mp3FrameHeader } from "./logic/mp3-frame-header.ts";

/** A format's test of a file's first bytes, and its decoding. */
type Format = [matches: (bytes: Uint8Array) => boolean, decode: (bytes: Uint8Array) => Decoding];

/** The decoding of a format whose decoder reads the whole file at once: one step, then the audio. */
const atOnce = (decode: (bytes: Uint8Array) => DecodedAudio) =>
	function* (bytes: Uint8Array): Decoding {
		yield 0;
		return decode(bytes);
	};

/** Whether `bytes` hold the ASCII `text` from byte `at`. */
const holds = (bytes: Uint8Array, text: string, at = 0) =>
	Array.from(text).every((char, i) => bytes[at + i] === char.charCodeAt(0));

const isAiff = (bytes: Uint8Array) =>
	holds(bytes, "FORM") && (holds(bytes, "AIFF", 8) || holds(bytes, "AIFC", 8));

/** The formats File > Import > Audio reads besides WAV, each told by how its files start. */
const FORMATS: Format[] = [
	[(bytes) => holds(bytes, "fLaC"), decodeFlac],
	[isAiff, atOnce(decodeAiff)],
	[(bytes) => holds(bytes, ".snd"), atOnce(decodeAu)],
	[(bytes) => holds(bytes, "OggS") && holds(bytes, "\x01vorbis", 28), decodeVorbis],
	[(bytes) => holds(bytes, "OggS") && holds(bytes, "OpusHead", 28), decodeOpus],
	[(bytes) => holds(bytes, "ID3") || mp3FrameHeader(bytes, 0) !== undefined, decodeMp3],
];

/** The decoding of an AIFF, AU, FLAC, MP3, Ogg Vorbis or Opus file, not started yet; undefined for a file in none of them. */
export function decodeAudioFile(file: HeadlessFile): Decoding | undefined {
	const format = FORMATS.find(([matches]) => matches(file.bytes));
	return format?.[1](file.bytes);
}
