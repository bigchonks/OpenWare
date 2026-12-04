import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { test } from "vitest";
import { expectNear, exported, openEditor, selectAll } from "./support.ts";

/** The criteria's "within 0.3 dB". */
const WITHIN = 0.3;

test("audio.limiter.ceiling", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.limiter", { threshold: -12, makeUpTarget: -12 });
	const audio = await exported(tool);
	const lastHalf = peakDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expectNear(lastHalf, -12, WITHIN, "peak of the last half second");
});

test("audio.limiter.make-up", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.limiter", { threshold: -10 });
	expectNear(peakDb(await exported(tool)), -1, WITHIN, "peak");
});
