import { sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { decoded, exported, makeTone, openFiles, random, selectAll } from "./support.ts";

test("audio.invert.samples", async () => {
	const tone = makeTone(random("audio.invert.samples"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.invert");
	const audio = await exported(tool);
	const original = await decoded(tone.file);
	const negated = (original.channels[0] ?? new Float32Array()).map((sample) => -sample);
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(audio.channels[0] ?? new Float32Array(), negated), "negated").toBe(true);
});
