import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const samples = () => Array.from(project.tracks[0]?.channels[0] ?? []);
test("Distortion clips at the clipping level and raises the result by the make-up gain", async () => {
	const tool = createSession();
	addTrack("sine", 8000, [Float32Array.from({ length: 800 }, (_, i) => 0.5 * Math.sin(i / 12.7))]);
	await tool.run("select.all");
	await tool.run("effect.distortion", { clippingLevel: -12, makeUpGain: 0 });
	const clipped = Math.max(...samples());
	expect(clipped).toBeCloseTo(10 ** (-12 / 20), 5);
	expect(samples().filter((sample) => sample === clipped).length).toBeGreaterThan(100);
	await tool.run("effect.distortion", { clippingLevel: -12, makeUpGain: 100 });
	expect(Math.max(...samples())).toBeCloseTo(1, 5);
	await tool.run("effect.distortion", { distortionType: "rectifier-distortion", drive: 100 });
	expect(Math.min(...samples())).toBeGreaterThanOrEqual(0);
});
