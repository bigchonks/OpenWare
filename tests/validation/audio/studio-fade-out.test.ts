import { lengthSeconds, rmsDb } from "@openware/e2e/audio";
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

test("audio.studio-fade-out.fade", async () => {
	const tone = makeTone(random("audio.studio-fade-out.fade"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.studio-fade-out");
	const audio = await exported(tool);
	// The faded tone is the one drawn for the run, as long as it.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(20);
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN), "last sample").toBeLessThanOrEqual(
		0.001,
	);
});
