import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

const CHANGE_TEMPO: [string, ...string[]] = ["Effect", "Pitch and Tempo", "Change Tempo"];

test("audio.change-tempo.double", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, CHANGE_TEMPO, { "Percent Change": 100 });
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 0.5, 0.5 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-tempo.bpm", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, CHANGE_TEMPO, {
		"Beats per minute from": 120,
		"Beats per minute to": 60,
	});
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "middle-half frequency");
});
