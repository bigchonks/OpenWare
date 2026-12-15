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
});
