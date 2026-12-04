import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.fades.in", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.fade-in");
	const audio = await exported(tool);
	expect(audio.channels[0]?.[0], "first sample").toBe(0);
	expectNear(rmsDb(audio, "first 10 %"), -33.8, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -9.5, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.fades.out", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.fade-out");
	const audio = await exported(tool);
	expectNear(rmsDb(audio, "first 10 %"), -9.5, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -33.8, TOLERANCE.aboutLevel, "last 10 % RMS");
	expectNear(audio.channels[0]?.at(-1) ?? 1, 0, 0.001, "last sample");
});
