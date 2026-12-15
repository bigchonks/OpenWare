import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	spanName,
	TOLERANCE,
} from "./support.ts";

test("audio.repeat.twice", async () => {
	const tone = makeTone(random("audio.repeat.twice"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.repeat", { numberOfRepeatsToAdd: 2 });
	const audio = await exported(tool);
	const length = 3 * tone.seconds;
	expectNear(lengthSeconds(audio), length, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, length)]);
});
