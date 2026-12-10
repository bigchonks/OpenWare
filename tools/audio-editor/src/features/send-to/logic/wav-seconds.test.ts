import { expect, test } from "vitest";
import { wavSeconds } from "./wav-seconds.ts";

/** A 16-bit WAV file at 8000 Hz with `channels` channels and `frames` frames, with `extra` bytes in a chunk before its data. */
function wav(frames: number, channels = 1, extra = 0): Uint8Array {
	const data = frames * channels * 2;
	const padded = extra + (extra % 2);
	const view = new DataView(new ArrayBuffer(44 + (extra > 0 ? 8 + padded : 0) + data));
	const bytes = new Uint8Array(view.buffer);
	const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
	text(0, "RIFF");
	text(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, channels, true);
	view.setUint32(24, 8000, true);
	view.setUint32(28, 8000 * channels * 2, true);
	view.setUint16(32, channels * 2, true);
	view.setUint16(34, 16, true);
	let at = 36;
	if (extra > 0) {
		text(at, "LIST");
		view.setUint32(at + 4, extra, true);
		at += 8 + padded;
	}
	text(at, "data");
	view.setUint32(at + 4, data, true);
	return bytes;
}

test("gives the length of a WAV file's audio, whatever its channels and the chunks before its data", () => {
	expect(wavSeconds(wav(8000))).toBe(1);
	expect(wavSeconds(wav(4000, 2))).toBe(0.5);
	expect(wavSeconds(wav(2000, 1, 7))).toBe(0.25);
	expect(wavSeconds(wav(0))).toBe(0);
});

test("gives 0 for a file that is no WAV", () => {
	expect(wavSeconds(new Uint8Array(4))).toBe(0);
	expect(wavSeconds(new TextEncoder().encode("ID3 not a wave file at all"))).toBe(0);
});
