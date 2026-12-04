import { rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll } from "./support.ts";

test("audio.chirp.default", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("generate.chirp");
	const audio = await exported(tool);
	const start = zeroCrossingFrequency(audio, "first 10 %");
	const end = zeroCrossingFrequency(audio, "last 10 %");
	expectNear(start, 480, 480 * 0.03, "first 10 % frequency");
	expectNear(end, 1275, 1275 * 0.03, "last 10 % frequency");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(10);
});
