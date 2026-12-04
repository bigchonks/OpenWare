import { rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, expectNear, exportAudio, generate, TOLERANCE, test } from "./support.ts";

test("audio.pluck.middle-c", async ({ app }) => {
	await generate(app, "Pluck", { Duration: "00:00:01.000" });
	const audio = await exportAudio(app);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		261.6,
		261.6 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(6);
});
