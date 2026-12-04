import { expect, test } from "@openware/e2e";
import { lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expectNear, exportAudio, generate, openEditor, TOLERANCE } from "./support.ts";

test("audio.risset-drum.decay", async ({ page }) => {
	const tool = await openEditor(page);
	await generate(tool, "Risset Drum");
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length (s)");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(20);
});
