import { peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll } from "./support.ts";

test("audio.click-removal.clicks", async () => {
	const tool = await openEditor("clicks.wav");
	await selectAll(tool);
	await tool.run("effect.click-removal");
	const audio = await exported(tool);
	expect(peakDb(audio), "peak").toBeLessThan(-5.5);
	expectNear(rmsDb(audio), -9.03, 0.5, "RMS");
});
