import { expect, test } from "vitest";
import { resample } from "./resample.ts";

const sine = (frequency: number, rate: number, seconds: number) =>
	Float32Array.from(
		{ length: rate * seconds },
		(_, i) => 0.5 * Math.sin((2 * Math.PI * frequency * i) / rate),
	);

test("returns a copy of the samples at the same rate", () => {
	const samples = sine(440, 8000, 0.1);
	const copy = resample(samples, 8000, 8000);
	expect(copy).toEqual(samples);
	expect(copy).not.toBe(samples);
});

test("keeps the length in time and the level of a tone when halving the rate", () => {
	const out = resample(sine(440, 44100, 0.1), 44100, 22050);
	expect(out).toHaveLength(2205);
	const middle = out.subarray(200, 2000);
	expect(Math.max(...middle)).toBeCloseTo(0.5, 2);
	expect(middle[100]).toBeCloseTo(0.5 * Math.sin((2 * Math.PI * 440 * 300) / 22050), 2);
});

test("filters out a tone above the new Nyquist frequency", () => {
	const out = resample(sine(15000, 44100, 0.1), 44100, 22050);
	expect(Math.max(...out.subarray(200, 2000).map(Math.abs))).toBeLessThan(0.01);
});
