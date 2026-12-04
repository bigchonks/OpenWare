import { isSilent, lengthSeconds, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectTime,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.reverb.tail", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 0, end: 1.5 });
	await applyEffect(app, ["Effect", "Delay and Reverb", "Reverb"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length (s)");
	expect(rmsDb(audio, { start: 0.6, end: 1 })).toBeGreaterThan(-50);
	expect(isSilent(audio, { start: 1.6, end: 2.5 })).toBe(true);
});
