// @vitest-environment node
import { expect, it } from "vitest";
import { SOUND_NAMES, soundFile } from "./sounds.ts";
import { isWaveFile } from "./wave-file.ts";

/** The loudest sample of a 16-bit WAV file, from 0 to 1. */
function peakOf(file: Uint8Array): number {
	const samples = new Int16Array(file.slice(44).buffer);
	return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0) / 32_767;
}

it("makes each sound a short WAV file that is heard, always the same one", () => {
	const files = SOUND_NAMES.map((name) => soundFile(name));
	expect(new Set(files.map(String)).size).toBe(18);
	for (const [index, file] of files.entries()) {
		expect(isWaveFile(file)).toBe(true);
		expect(file.length).toBeLessThan(200_000);
		expect(peakOf(file)).toBeGreaterThan(0.5);
		expect(soundFile(SOUND_NAMES[index] ?? "Wind")).toBe(file);
	}
});

it("knows a WAV file by its format and its samples", () => {
	const file = soundFile("Click");
	expect(isWaveFile(file.slice(0, 44))).toBe(false);
	expect(isWaveFile(new Uint8Array(0))).toBe(false);
	const endless = file.slice();
	new DataView(endless.buffer).setUint32(16, 0xffffffff, true);
	expect(isWaveFile(endless)).toBe(false);
});
