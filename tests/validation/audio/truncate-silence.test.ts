import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.truncate-silence.default", async () => {
	const tool = await openEditor("gap.wav");
	await selectAll(tool);
	await tool.run("effect.truncate-silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1.5, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.truncate-silence.compress", async () => {
	const tool = await openEditor("gap.wav");
	await selectAll(tool);
	await tool.run("effect.truncate-silence", { action: "compress", compressTo: 50 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2.25, 2.25 * TOLERANCE.aboutLength, "length");
});
