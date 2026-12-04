import { sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, fixtureAudio, openEditor, selectAll } from "./support.ts";

test("audio.reverse.samples", async () => {
	const tool = await openEditor("ramp.wav");
	await selectAll(tool);
	await tool.run("effect.reverse");
	const audio = await exported(tool);
	const ramp = await fixtureAudio("ramp.wav");
	const reversed = Float32Array.from(ramp.channels[0] ?? []).reverse();
	const samples = audio.channels[0] ?? new Float32Array();
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(samples, reversed), "ramp.wav reversed").toBe(true);
	expectNear(samples[0] ?? 0, 0.5, 0.001, "first sample");
	expectNear(samples.at(-1) ?? 0, -0.5, 0.001, "last sample");
});
