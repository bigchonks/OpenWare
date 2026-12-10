import { describe, expect, it } from "vitest";
import { decodeWav } from "./decode-wav.ts";

/** A stereo WAV file at 8000 Hz of format `tag` at `bits` per sample, holding `data`. */
function wav(tag: number, bits: number, data: Uint8Array): Uint8Array {
	const view = new DataView(new ArrayBuffer(44 + data.length));
	new Uint8Array(view.buffer).set(new TextEncoder().encode("RIFF----WAVEfmt "));
	new Uint8Array(view.buffer).set(new TextEncoder().encode("data"), 36);
	view.setUint32(16, 16, true);
	view.setUint32(20, tag + (2 << 16), true);
	view.setUint32(24, 8000, true);
	view.setUint32(32, bits / 4 + bits * 65536, true);
	view.setUint32(40, data.length, true);
	new Uint8Array(view.buffer).set(data, 44);
	return new Uint8Array(view.buffer);
}

/** Interleaved samples as 16-bit little-endian bytes. */
function pcm16(samples: number[]): Uint8Array {
	const view = new DataView(new ArrayBuffer(2 * samples.length));
	for (const [i, sample] of samples.entries()) view.setInt16(2 * i, sample, true);
	return new Uint8Array(view.buffer);
}

describe("decodeWav", () => {
	it("divides each 16-bit sample by 32768, channel by channel", () => {
		const decoded = decodeWav(wav(1, 16, pcm16([16384, -16384, 32767, -32768])));
		expect(decoded?.sampleRate).toBe(8000);
		expect(decoded?.channels.map((samples) => Array.from(samples))).toEqual([
			[0.5, 32767 / 32768],
			[-0.5, -1],
		]);
	});

	it("reads 32-bit float samples as they are", () => {
		const data = new Uint8Array(Float32Array.from([0.25, -0.75]).buffer);
		const decoded = decodeWav(wav(3, 32, data));
		expect(decoded?.channels.map((samples) => Array.from(samples))).toEqual([[0.25], [-0.75]]);
	});

	it("leaves other files to the other decoders", () => {
		expect(decodeWav(new TextEncoder().encode("not audio"))).toBeUndefined();
	});
});
