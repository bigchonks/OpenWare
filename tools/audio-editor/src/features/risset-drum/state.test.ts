import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

test("Risset Drum lasts as long as Decay, peaks at its amplitude and falls away", async () => {
	const tool = createSession();
	await tool.run("generate.risset-drum", { decay: 0.5, amplitude: 0.5 });
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	const peak = (from: number, to: number) =>
		samples.subarray(from, to).reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
	expect(samples.length).toBe(22050);
	expect(peak(0, 22050)).toBeCloseTo(0.5, 6);
	expect(peak(19845, 22050)).toBeLessThan(0.005);
});
