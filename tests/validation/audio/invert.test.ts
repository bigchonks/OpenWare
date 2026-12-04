import { sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { exported, fixtureAudio, openEditor, selectAll } from "./support.ts";

test("audio.invert.samples", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.invert");
	const audio = await exported(tool);
	const tone = await fixtureAudio("tone.wav");
	const negated = (tone.channels[0] ?? new Float32Array()).map((sample) => -sample);
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(audio.channels[0] ?? new Float32Array(), negated), "negated").toBe(true);
});
