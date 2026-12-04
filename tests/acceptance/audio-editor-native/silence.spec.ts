import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import {
	expect,
	expectNear,
	exportAudio,
	generate,
	importEach,
	selectTime,
	setCursor,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.silence.insert", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await generate(app, "Silence", { Duration: "00:00:02.000" });
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 2.5 }), "0.5 to 2.5 s silent").toBe(true);
});

test("audio.silence.replace", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await generate(app, "Silence");
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.25, end: 0.75 }), "0.25 to 0.75 s silent").toBe(true);
});
