import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Limiter keeps peaks at the threshold, lowering the gain ahead of them and recovering after, then raises them to the make-up target", async () => {
	const tool = createSession();
	const spike = new Float32Array(200).fill(0.1);
	spike[100] = 1;
	addTrack("spike", 1000, [spike]);
	await tool.run("select.all");
	await tool.run("effect.limiter", {
		threshold: -20,
		makeUpTarget: -14,
		kneeWidth: 0,
		lookahead: 10,
		release: 10,
	});
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	const peak = samples.reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
	expect(20 * Math.log10(peak)).toBeCloseTo(-14, 6);
	// Lower just before and after the peak, and back to the make-up gain of 6 dB far from it.
	expect(samples[95]).toBeLessThan(samples[50] ?? 0);
	expect(samples[105]).toBeLessThan(samples[150] ?? 0);
	expect(samples[0]).toBeCloseTo(0.1 * 10 ** (6 / 20), 3);
});
