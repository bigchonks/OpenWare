import { lengthSeconds, onsets } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, TOLERANCE } from "./support.ts";

test("audio.rhythm-track.bars", async () => {
	const tool = await emptyEditor();
	await tool.run("generate.rhythm-track", { numberOfBars: 2 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 4, TOLERANCE.length, "length");
	const times = onsets(audio);
	expect(times).toHaveLength(8);
	times.forEach((time, beat) => {
		expectNear(time, beat * 0.5, TOLERANCE.length, `onset ${beat + 1}`);
	});
});
