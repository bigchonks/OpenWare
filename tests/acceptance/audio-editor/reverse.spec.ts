import { expect, test } from "@openware/e2e";
import { sameSamples } from "@openware/e2e/audio";
import { choose, expectNear, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

test("audio.reverse.samples", async ({ page }) => {
	const tool = await openWith(page, "ramp.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Special", "Reverse");
	const audio = await exportAudio(page, tool);
	const ramp = await fixtureAudio("ramp.wav");
	const reversed = Float32Array.from(ramp.channels[0] ?? []).reverse();
	const samples = audio.channels[0] ?? new Float32Array();
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(samples, reversed)).toBe(true);
	expectNear(samples[0] ?? 0, 0.5, 0.001, "first sample");
	expectNear(samples.at(-1) ?? 0, -0.5, 0.001, "last sample");
});
