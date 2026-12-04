import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

const ADJUSTABLE_FADE: [string, ...string[]] = ["Effect", "Fading", "Adjustable Fade"];

test("audio.adjustable-fade.partial", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ADJUSTABLE_FADE, {
		"Fade Type": "Fade Up",
		"Start (or end)": 50,
		"End (or start)": 100,
	});
	const audio = await exportAudio(app);
	const end = lengthSeconds(audio);
	expectNear(peakDb(audio, { start: 0, end: 0.01 }), -12, TOLERANCE.aboutLevel, "first 10 ms peak");
	expectNear(peakDb(audio, { start: end - 0.01 }), -6, TOLERANCE.aboutLevel, "last 10 ms peak");
});

test("audio.adjustable-fade.preset", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ADJUSTABLE_FADE, { "Handy Presets (override controls)": "Linear Out" });
	const audio = await exportAudio(app);
	expectNear(rmsDb(audio, "first 10 %"), -9.5, TOLERANCE.aboutLevel, "first 10 % RMS");
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN)).toBeLessThanOrEqual(0.001);
});
