import { rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, TOLERANCE } from "./support.ts";

test("audio.pluck.middle-c", async () => {
	const tool = await emptyEditor();
	await tool.run("generate.pluck", { duration: 1 });
	const audio = await exported(tool);
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 261.6, 261.6 * TOLERANCE.aboutFrequency, "middle-half frequency");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(6);
});
