import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	expectSpans,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.repeat.twice", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Special", "Repeat"], { "Number of repeats to add": 2 });
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	await expectSpans(app, "tone", ["tone, 0.000 to 3.000 s"]);
});
