import { expect, test } from "@openware/e2e";
import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

test("audio.paulstretch.ten", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Pitch and Tempo", "Paulstretch"]);
	const audio = await exportAudio(page, tool);
	expect(lengthSeconds(audio)).toBeGreaterThanOrEqual(9.5);
	expect(lengthSeconds(audio)).toBeLessThanOrEqual(10.5);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		440,
		440 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});
