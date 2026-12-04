import { lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expect, expectNear, exportAudio, generate, TOLERANCE, test } from "./support.ts";

test("audio.risset-drum.decay", async ({ app }) => {
	await generate(app, "Risset Drum");
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length (s)");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(20);
});
