import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeShortTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.paulstretch.ten", async () => {
	const tone = makeShortTone(random("audio.paulstretch.ten"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.paulstretch");
	const audio = await exported(tool);
	// Ten times as long, within half the tone's own length.
	expect(lengthSeconds(audio), "length").toBeGreaterThanOrEqual(9.5 * tone.seconds);
	expect(lengthSeconds(audio), "length").toBeLessThanOrEqual(10.5 * tone.seconds);
	const frequency = zeroCrossingFrequency(audio, "middle half");
	const expected = tone.frequency;
	expectNear(frequency, expected, expected * TOLERANCE.aboutFrequency, "middle-half frequency");
});
