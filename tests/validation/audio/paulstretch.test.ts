import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.paulstretch.ten", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.paulstretch");
	const audio = await exported(tool);
	expect(lengthSeconds(audio), "length").toBeGreaterThanOrEqual(9.5);
	expect(lengthSeconds(audio), "length").toBeLessThanOrEqual(10.5);
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, "middle-half frequency");
});
