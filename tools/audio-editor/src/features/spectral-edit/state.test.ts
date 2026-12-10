import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";
import { withoutBand } from "./logic/without-band.ts";

const RATE = 8000;
const sine = (hz: number, i: number) => 0.25 * Math.sin((2 * Math.PI * hz * i) / RATE);
/** The level of `hz` in `samples` at 8000 Hz, from their correlation with it over the middle half. */
function level(samples: Float32Array, hz: number): number {
	let [re, im] = [0, 0];
	for (let i = RATE / 4; i < (3 * RATE) / 4; i++) {
		re += (samples[i] ?? 0) * Math.cos((2 * Math.PI * hz * i) / RATE);
		im += (samples[i] ?? 0) * Math.sin((2 * Math.PI * hz * i) / RATE);
	}
	return (4 * Math.hypot(re, im)) / RATE;
}
/** A session holding one second of 100 Hz and 2000 Hz sines, all selected, with `low` to `high` Hz selected when given. */
async function chord(band?: { low?: number; high?: number }) {
	const tool = createSession();
	addTrack("chord", RATE, [
		Float32Array.from({ length: RATE }, (_, i) => sine(100, i) + sine(2000, i)),
	]);
	await tool.run("select.all");
	if (band) await tool.run("select.frequencies", band);
	const samples = () => project.tracks[0]?.channels[0] ?? new Float32Array();
	return { tool, samples };
}

describe("spectral tools", () => {
	it("Spectral Delete takes out the band and keeps the rest", async () => {
		const { tool, samples } = await chord({ low: 50, high: 200 });
		await tool.run("effect.spectral-delete");
		expect(level(samples(), 100)).toBeLessThan(0.25 / 10);
		expect(level(samples(), 2000)).toBeCloseTo(0.25, 2);
	});

	it("Parametric EQ lowers the band by its gain and Shelves lower what lies outside it", async () => {
		const eq = await chord({ low: 50, high: 200 });
		await eq.tool.run("effect.spectral-parametric-eq", { gain: -12 });
		expect(20 * Math.log10(level(eq.samples(), 100) / 0.25)).toBeCloseTo(-12, 0);
		const shelves = await chord({ low: 500, high: 1000 });
		await shelves.tool.run("effect.spectral-shelves", { gain: -12 });
		expect(level(shelves.samples(), 100)).toBeLessThan(0.1);
		expect(level(shelves.samples(), 2000)).toBeLessThan(0.1);
	});

	it("Multi Tool notches a band, or passes what lies above a low edge alone", async () => {
		const notch = await chord({ low: 50, high: 200 });
		await notch.tool.run("effect.spectral-multi-tool");
		expect(level(notch.samples(), 100)).toBeLessThan(0.01);
		const highPass = await chord({ low: 1000 });
		await highPass.tool.run("effect.spectral-multi-tool");
		expect(level(highPass.samples(), 100)).toBeLessThan(0.001);
		expect(level(highPass.samples(), 2000)).toBeCloseTo(0.25, 1);
	});

	it("refuses with no frequencies selected and changes nothing", async () => {
		const { tool, samples } = await chord();
		const before = samples();
		await expect(tool.run("effect.spectral-delete")).rejects.toThrow(/spectral selection/);
		expect(samples()).toBe(before);
	});
});

describe("withoutBand", () => {
	it("gives the samples back when it takes out nothing", () => {
		const samples = Float32Array.from({ length: 3000 }, (_, i) => sine(440, i));
		const out = withoutBand(samples, RATE, [5000, 6000]);
		expect(Math.max(...out.map((value, i) => Math.abs(value - (samples[i] ?? 0))))).toBeLessThan(
			1e-5,
		);
	});
});
