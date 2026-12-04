import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	exportAudio,
	openWith,
	selectTime,
	TOLERANCE,
} from "./support.ts";

test("audio.reverb.tail", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 0, end: 1.5 });
	await applyEffect(tool, ["Effect", "Delay and Reverb", "Reverb"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length (s)");
	expect(rmsDb(audio, { start: 0.6, end: 1 })).toBeGreaterThan(-50);
	expect(isSilent(audio, { start: 1.6, end: 2.5 })).toBe(true);
});
