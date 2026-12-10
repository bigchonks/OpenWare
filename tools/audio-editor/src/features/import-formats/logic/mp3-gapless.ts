import type { Mp3FrameHeader } from "./mp3-frame-header.ts";

/** What an encoder's Xing or Info frame says of the stream: its frames, and the samples to drop at each end. */
export interface Mp3Gapless {
	frames: number;
	delay: number;
	padding: number;
}

/** The delay of the decoder's own filterbank, which the encoder's delay does not count. */
const DECODER_DELAY = 529;

const text = (bytes: Uint8Array, at: number, length: number) =>
	new TextDecoder().decode(bytes.subarray(at, at + length));

/** The size of the side information, which the Xing tag follows. */
function sideInfoSize(header: Mp3FrameHeader): number {
	if (header.granules === 2) return header.channels === 1 ? 17 : 32;
	return header.channels === 1 ? 9 : 17;
}

/**
 * The gapless playback information of the Xing or Info frame at `at`, when the first frame is one:
 * its frame count and, from a LAME tag, the encoder delay and padding, each with the decoder's
 * delay added at the start and taken from the end. Undefined when the frame holds audio.
 */
export function mp3Gapless(
	bytes: Uint8Array,
	at: number,
	header: Mp3FrameHeader,
): Mp3Gapless | undefined {
	const tag = at + 4 + (header.protected ? 2 : 0) + sideInfoSize(header);
	if (!["Xing", "Info"].includes(text(bytes, tag, 4))) return undefined;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const flags = view.getUint32(tag + 4);
	const frames = flags & 1 ? view.getUint32(tag + 8) : 0;
	const lame =
		tag +
		8 +
		[1, 2, 4, 8].reduce((size, flag, i) => size + (flags & flag ? ([4, 4, 100, 4][i] ?? 0) : 0), 0);
	if (lame + 24 > bytes.length || !/^(LAME|Lavf|Lavc)/.test(text(bytes, lame, 4))) {
		return { frames, delay: 0, padding: 0 };
	}
	const [high = 0, middle = 0, low = 0] = bytes.subarray(lame + 21, lame + 24);
	const delay = (high << 4) | (middle >> 4);
	const padding = ((middle & 0x0f) << 8) | low;
	return { frames, delay: delay + DECODER_DELAY, padding: Math.max(0, padding - DECODER_DELAY) };
}
