import { lengthSeconds, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.chirp.default", async () => {
	const tone = makeTone(random("audio.chirp.default"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("generate.chirp");
	const audio = await exported(tool);
	// The chirp fills the selection, whose length the tone drawn for the run sets.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const start = zeroCrossingFrequency(audio, "first 10 %");
	const end = zeroCrossingFrequency(audio, "last 10 %");
	expectNear(start, 480, 480 * 0.03, "first 10 % frequency");
	expectNear(end, 1275, 1275 * 0.03, "last 10 % frequency");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(10);
	// From 200 to 3,200 Hz the middle half averages about 870 Hz by equal ratios, 1,700 in a line.
	await selectAll(tool);
	const sweep = { frequencyStart: 200, frequencyEnd: 3200, interpolation: "logarithmic" };
	await tool.run("generate.chirp", sweep);
	const middle = zeroCrossingFrequency(await exported(tool), "middle half");
	expect(middle, "logarithmic middle-half frequency").toBeLessThan(1200);
});
