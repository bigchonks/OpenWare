import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.echo.decay", async () => {
	const tool = await openEditor("gap.wav");
	await selectAll(tool);
	await tool.run("effect.echo", { delayTime: 1, decayFactor: 0.5 });
	const audio = await exported(tool);
	const echo = { start: 1, end: 1.5 };
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 1 }), "0.5 to 1.0 s is silent").toBe(true);
	expectNear(zeroCrossingFrequency(audio, echo), 440, 440 * TOLERANCE.frequency, "echo frequency");
	expectNear(peakDb(audio, echo), -12, TOLERANCE.aboutLevel, "echo peak");
});
