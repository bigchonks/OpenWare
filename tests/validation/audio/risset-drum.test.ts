import { lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, hundredths, random, TOLERANCE } from "./support.ts";

test("audio.risset-drum.decay", async () => {
	const decay = hundredths(random("audio.risset-drum.decay"), 1.5, 2.5);
	const tool = await emptyEditor();
	await tool.run("generate.risset-drum", { decay });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), decay, decay * TOLERANCE.aboutLength, "length");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(20);
});
