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

test("audio.paulstretch.ten", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Pitch and Tempo", "Paulstretch"]);
	const audio = await exportAudio(app);
	expect(lengthSeconds(audio)).toBeGreaterThanOrEqual(9.5);
	expect(lengthSeconds(audio)).toBeLessThanOrEqual(10.5);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		440,
		440 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});
