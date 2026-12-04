import { expect, test } from "@openware/e2e";
import { sameSamples } from "@openware/e2e/audio";
import { choose, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

test("audio.invert.samples", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Special", "Invert");
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	const negated = (tone.channels[0] ?? new Float32Array()).map((sample) => -sample);
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(audio.channels[0] ?? new Float32Array(), negated)).toBe(true);
});
