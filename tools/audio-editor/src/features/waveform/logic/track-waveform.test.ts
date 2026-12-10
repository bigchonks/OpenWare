import { describe, expect, it } from "vitest";
import { trackWaveform } from "./track-waveform.ts";

/** A mono track at 10 Hz holding the samples 0 to 0.9 in one clip from 0 to 1 s. */
const ramp = {
	sampleRate: 10,
	channels: [Float32Array.from({ length: 10 }, (_, i) => i / 10)],
	clips: [{ start: 0, end: 1 }],
};

describe("trackWaveform", () => {
	it("gives the lowest and highest sample in each column", () => {
		const [columns] = trackWaveform(ramp, { start: 0, end: 1, width: 2 });
		expect(columns?.map((column) => column?.map((value) => Math.round(value * 10)))).toEqual([
			[0, 4],
			[5, 9],
		]);
	});

	it("gives null where no clip is", () => {
		const [columns] = trackWaveform(ramp, { start: 0, end: 2, width: 4 });
		expect(columns?.slice(2)).toEqual([null, null]);
	});
});
