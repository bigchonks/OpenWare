import { expect, test } from "@openware/e2e";
import { rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expectNear, exportAudio, generate, openEditor, TOLERANCE } from "./support.ts";

test("audio.pluck.middle-c", async ({ page }) => {
	const tool = await openEditor(page);
	await generate(tool, "Pluck", { Duration: "00:00:01.000" });
	const audio = await exportAudio(page, tool);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		261.6,
		261.6 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(6);
});
