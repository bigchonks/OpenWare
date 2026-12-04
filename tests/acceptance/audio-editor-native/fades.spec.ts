import { rmsDb } from "@openware/e2e/audio";
import {
	choose,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.fades.in", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Effect", "Fading", "Fade In");
	const audio = await exportAudio(app);
	expect(audio.channels[0]?.[0], "first sample").toBe(0);
	expectNear(rmsDb(audio, "first 10 %"), -33.8, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -9.5, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.fades.out", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Effect", "Fading", "Fade Out");
	const audio = await exportAudio(app);
	expectNear(rmsDb(audio, "first 10 %"), -9.5, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -33.8, TOLERANCE.aboutLevel, "last 10 % RMS");
	expectNear(audio.channels[0]?.at(-1) ?? 1, 0, 0.001, "last sample");
});
