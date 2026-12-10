import { expect, test } from "vitest";
import { encodeWav } from "./encode-wav.ts";

const text = (bytes: Uint8Array, at: number, length: number) =>
	new TextDecoder().decode(bytes.subarray(at, at + length));

test("writes 16-bit PCM with a 16-byte fmt chunk, clipping at full scale", () => {
	const bytes = encodeWav([Float32Array.from([0, 0.5, -1, 2])], 44100, "pcm16");
	const view = new DataView(bytes.buffer);
	expect(text(bytes, 0, 4) + text(bytes, 8, 8)).toBe("RIFFWAVEfmt ");
	expect([view.getUint16(20, true), view.getUint32(24, true), view.getUint16(34, true)]).toEqual([
		1, 44100, 16,
	]);
	expect(text(bytes, 36, 4)).toBe("data");
	expect(view.getUint32(40, true)).toBe(8);
	expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([
		0, 16384, -32768, 32767,
	]);
});

test("interleaves channels as signed 24-bit PCM", () => {
	const bytes = encodeWav([Float32Array.from([-0.5]), Float32Array.from([0.25])], 22050, "pcm24");
	const view = new DataView(bytes.buffer);
	expect(view.getUint16(32, true)).toBe(6);
	expect(Array.from(bytes.subarray(44, 50))).toEqual([0x00, 0x00, 0xc0, 0x00, 0x00, 0x20]);
});

test("gives μ-law a fact chunk and pads its odd-sized data", () => {
	const bytes = encodeWav([Float32Array.from([0, 0, 0])], 8000, "ulaw");
	const view = new DataView(bytes.buffer);
	expect([view.getUint32(16, true), view.getUint16(20, true)]).toEqual([18, 7]);
	expect(text(bytes, 38, 4)).toBe("fact");
	expect(view.getUint32(46, true)).toBe(3);
	expect(Array.from(bytes.subarray(58))).toEqual([0xff, 0xff, 0xff, 0]);
	expect(view.getUint32(4, true)).toBe(bytes.length - 8);
});
