import { sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectNear,
	exported,
	makeRamp,
	openFiles,
	random,
	selectAll,
} from "./support.ts";

test("audio.reverse.samples", async () => {
	const ramp = makeRamp(random("audio.reverse.samples"));
	const tool = await openFiles(ramp.file);
	await selectAll(tool);
	await tool.run("effect.reverse");
	const audio = await exported(tool);
	const original = await decoded(ramp.file);
	const reversed = Float32Array.from(original.channels[0] ?? []).reverse();
	const samples = audio.channels[0] ?? new Float32Array();
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(samples, reversed), "the ramp reversed").toBe(true);
	expectNear(samples[0] ?? 0, ramp.high, 0.001, "first sample");
	expectNear(samples.at(-1) ?? 0, ramp.low, 0.001, "last sample");
});
