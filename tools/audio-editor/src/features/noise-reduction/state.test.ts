import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";
import { fft } from "../../shared/fft.ts";

const RATE = 8000;
/** Quiet noise from a fixed seed for 2 s, with a loud 500 Hz tone over it in the second second. */
function noisyTone(): Float32Array {
	let seed = 1;
	const noise = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed / 2147483647 - 0.5) * 0.02;
	};
	const tone = (i: number) => (i >= RATE ? 0.5 * Math.sin((2 * Math.PI * 500 * i) / RATE) : 0);
	return Float32Array.from({ length: 2 * RATE }, (_, i) => noise() + tone(i));
}
const rmsDb = (from: number, to: number) => {
	const part =
		project.tracks[0]?.channels[0]?.subarray(from * RATE, to * RATE) ?? new Float32Array();
	return 10 * Math.log10(part.reduce((sum, x) => sum + x * x, 0) / part.length);
};

test("The transform finds a tone in its band and gives the samples back when inverted", () => {
	const re = Float64Array.from({ length: 16 }, (_, i) => Math.cos((2 * Math.PI * 3 * i) / 16));
	const im = new Float64Array(16);
	fft(re, im);
	expect(Array.from(re, (x) => Math.round(x)).join()).toBe("0,0,0,8,0,0,0,0,0,0,0,0,0,8,0,0");
	fft(re, im, true);
	expect(Math.abs((re[1] ?? 0) / 16 - Math.cos((2 * Math.PI * 3) / 16))).toBeLessThan(1e-9);
});

/** The noisy tone open with a noise profile taken from its first second, and all of it selected. */
async function profiled() {
	const tool = createSession();
	addTrack("noisy", RATE, [noisyTone()]);
	await tool.run("select.all");
	await expect(tool.run("effect.noise-reduction")).rejects.toThrow(/Get Noise Profile/);
	await tool.run("select.time", { start: 0, end: 1, tracks: [0] });
	await tool.run("effect.get-noise-profile");
	await tool.run("select.all");
	return tool;
}

test("Noise Reduction asks for a profile first, then lowers the noise and keeps the tone", async () => {
	const tool = await profiled();
	const [noise, tone] = [rmsDb(0, 0.9), rmsDb(1.1, 1.9)];
	await tool.run("effect.noise-reduction", { noiseReduction: 12 });
	expect(noise - rmsDb(0, 0.9)).toBeGreaterThan(9);
	expect(Math.abs(tone - rmsDb(1.1, 1.9))).toBeLessThan(0.5);
});

test("Residue leaves only what Reduce removes", async () => {
	const tool = await profiled();
	const noise = rmsDb(0, 0.9);
	await tool.run("effect.noise-reduction", { noiseReduction: 12, residue: "true" });
	expect(rmsDb(1.1, 1.9)).toBeLessThan(noise);
	expect(noise - rmsDb(0, 0.9)).toBeLessThan(3);
});
