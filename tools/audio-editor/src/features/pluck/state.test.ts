import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

/** The peak of the samples from `from` to `to`. */
const peak = (samples: Float32Array, from: number, to: number) =>
	samples.subarray(from, to).reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
test("Pluck rings at its pitch from the pluck's level down to the fade-out type's final level", async () => {
	const tool = createSession();
	await tool.run("generate.pluck", { pluckMidiPitch: 69, duration: 0.5 });
	await tool.run("select.none");
	await tool.run("generate.pluck", { pluckMidiPitch: 69, fadeOutType: "gradual", duration: 0.5 });
	const [abrupt = new Float32Array(), gradual = new Float32Array()] = project.tracks.map(
		(track) => track.channels[0] ?? new Float32Array(),
	);
	expect(peak(abrupt, 0, 100)).toBeCloseTo(0.8, 2);
	expect(peak(abrupt, 21000, 22050)).toBeGreaterThan(0.01);
	expect(peak(abrupt, 21000, 22050)).toBeLessThan(0.03);
	expect(peak(gradual, 21000, 22050)).toBeLessThan(0.002);
	// Two zero crossings a period: about 220 in the first quarter second at 440 Hz.
	const crossings = abrupt.subarray(1, 11025).filter((sample, i) => sample * (abrupt[i] ?? 0) < 0);
	expect(Math.abs(crossings.length - 220)).toBeLessThanOrEqual(2);
});
