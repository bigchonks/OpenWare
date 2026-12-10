import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** The largest sample size of the first track from sample `from` on. */
const peak = (from = 0) =>
	(project.tracks[0]?.channels[0] ?? new Float32Array())
		.slice(from)
		.reduce((top, s) => Math.max(top, Math.abs(s)), 0);
/** A session holding one track of a 100 Hz sine at `amplitude`, all of it selected. */
async function sineSession(amplitude: number) {
	const tool = createSession();
	addTrack("sine", 8000, [
		Float32Array.from({ length: 8000 }, (_, i) => amplitude * Math.sin(i / 12.7)),
	]);
	await tool.run("select.all");
	return tool;
}
test("Legacy Compressor lowers audio above the threshold by the ratio and can make it up to 0 dB", async () => {
	const tool = await sineSession(0.5);
	await tool.run("effect.legacy-compressor", { makeUpGainFor0DbAfterCompressing: false });
	// An RMS level of -9 dB, 3 dB over the threshold, falls by about half that at 2:1.
	const fall = 20 * Math.log10(peak(6000) / 0.5);
	expect(fall).toBeLessThan(-1);
	expect(fall).toBeGreaterThan(-3);
	await tool.run("effect.legacy-compressor");
	expect(peak()).toBeCloseTo(1, 6);
});
test("Legacy Limiter keeps the audio within the limit as each type does", async () => {
	const tool = await sineSession(0.5);
	const limit = (settings: Record<string, unknown>) => tool.run("effect.legacy-limiter", settings);
	await limit({ type: "hard-limit", limitTo: -10 });
	expect(peak()).toBeCloseTo(10 ** -0.5, 4);
	await limit({ type: "hard-clip", limitTo: -10, inputGainMonoLeft: 6 });
	expect(peak()).toBeCloseTo(10 ** -0.5, 4);
	await limit({ type: "soft-clip", limitTo: -6, applyMakeUpGain: true });
	expect(peak()).toBeLessThan(1);
	expect(peak()).toBeGreaterThan(0.5);
});
