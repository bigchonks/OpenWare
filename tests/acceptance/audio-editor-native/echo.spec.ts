import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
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

test("audio.echo.decay", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Delay and Reverb", "Echo"], {
		"Delay time (seconds)": 1,
		"Decay factor": 0.5,
	});
	const audio = await exportAudio(app);
	const echo = { start: 1, end: 1.5 };
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 1 }), "0.5 to 1.0 s silent").toBe(true);
	expectNear(zeroCrossingFrequency(audio, echo), 440, 440 * TOLERANCE.frequency, "echo frequency");
	expectNear(peakDb(audio, echo), -12, TOLERANCE.aboutLevel, "echo peak");
});
