import { lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, TOLERANCE } from "./support.ts";

test("audio.risset-drum.decay", async () => {
	const tool = await emptyEditor();
	await tool.run("generate.risset-drum");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(20);
});
