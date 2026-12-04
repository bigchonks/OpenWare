import { isSilent, lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, select, TOLERANCE } from "./support.ts";

test("audio.reverb.tail", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 0, 1.5);
	await tool.run("effect.reverb");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(rmsDb(audio, { start: 0.6, end: 1 }), "RMS of 0.6 to 1.0 s").toBeGreaterThan(-50);
	expect(isSilent(audio, { start: 1.6, end: 2.5 }), "1.6 to 2.5 s is silent").toBe(true);
});
