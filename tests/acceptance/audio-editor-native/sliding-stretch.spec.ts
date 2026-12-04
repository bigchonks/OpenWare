import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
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

const SLIDING_STRETCH: [string, ...string[]] = ["Effect", "Pitch and Tempo", "Sliding Stretch"];

test("audio.sliding-stretch.pitch", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, SLIDING_STRETCH, {
		"Initial Pitch Shift (semitones)": 12,
		"Final Pitch Shift (semitones)": 12,
	});
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.aboutLength, "length (s)");
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		880,
		880 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});

test("audio.sliding-stretch.tempo", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, SLIDING_STRETCH, { "Final Tempo Change (%)": 100 });
	const audio = await exportAudio(app);
	expect(lengthSeconds(audio)).toBeGreaterThanOrEqual(0.6);
	expect(lengthSeconds(audio)).toBeLessThanOrEqual(0.85);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		440,
		440 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});
