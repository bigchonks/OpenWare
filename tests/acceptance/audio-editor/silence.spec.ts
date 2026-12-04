import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import {
	expectNear,
	exportAudio,
	generate,
	openWith,
	selectTime,
	setCursor,
	TOLERANCE,
} from "./support.ts";

test("audio.silence.insert", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await generate(tool, "Silence", { Duration: "00:00:02.000" });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 2.5 }), "0.5 to 2.5 s silent").toBe(true);
});

test("audio.silence.replace", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await generate(tool, "Silence");
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.25, end: 0.75 }), "0.25 to 0.75 s silent").toBe(true);
});
