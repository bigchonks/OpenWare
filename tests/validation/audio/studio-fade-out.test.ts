import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { exported, openEditor, selectAll } from "./support.ts";

test("audio.studio-fade-out.fade", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.studio-fade-out");
	const audio = await exported(tool);
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(20);
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN), "last sample").toBeLessThanOrEqual(
		0.001,
	);
});
