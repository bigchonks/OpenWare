import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { clipSpans, expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.repeat.twice", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.repeat", { numberOfRepeatsToAdd: 2 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 3.000 s"]);
});
