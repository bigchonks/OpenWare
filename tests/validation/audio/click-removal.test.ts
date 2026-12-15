import { peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { db, expectNear, exported, makeClicks, openFiles, random, selectAll } from "./support.ts";

test("audio.click-removal.clicks", async () => {
	const clicks = makeClicks(random("audio.click-removal.clicks"));
	const tool = await openFiles(clicks.file);
	await selectAll(tool);
	await tool.run("effect.click-removal");
	const audio = await exported(tool);
	// Without its clicks the tone peaks at its own level, and its RMS is 3.01 dB lower.
	const level = db(clicks.amplitude);
	expect(peakDb(audio), "peak").toBeLessThan(level + 0.52);
	expectNear(rmsDb(audio), level - 3.01, 0.5, "RMS");
});
