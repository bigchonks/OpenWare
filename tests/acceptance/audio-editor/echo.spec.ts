import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

test("audio.echo.decay", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Delay and Reverb", "Echo"], {
		"Delay time (seconds)": 1,
		"Decay factor": 0.5,
	});
	const audio = await exportAudio(page, tool);
	const echo = { start: 1, end: 1.5 };
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 1 }), "0.5 to 1.0 s silent").toBe(true);
	expectNear(zeroCrossingFrequency(audio, echo), 440, 440 * TOLERANCE.frequency, "echo frequency");
	expectNear(peakDb(audio, echo), -12, TOLERANCE.aboutLevel, "echo peak");
});
