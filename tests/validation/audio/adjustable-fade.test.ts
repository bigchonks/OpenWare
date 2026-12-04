import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.adjustable-fade.partial", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.adjustable-fade", { fadeType: "fade-up", start: 50, end: 100 });
	const audio = await exported(tool);
	const end = lengthSeconds(audio);
	expectNear(peakDb(audio, { start: 0, end: 0.01 }), -12, TOLERANCE.aboutLevel, "first 10 ms peak");
	expectNear(peakDb(audio, { start: end - 0.01 }), -6, TOLERANCE.aboutLevel, "last 10 ms peak");
});

test("audio.adjustable-fade.preset", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.adjustable-fade", { handyPresets: "linear-out" });
	const audio = await exported(tool);
	expectNear(rmsDb(audio, "first 10 %"), -9.5, TOLERANCE.aboutLevel, "first 10 % RMS");
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN), "last sample").toBeLessThanOrEqual(
		0.001,
	);
});
