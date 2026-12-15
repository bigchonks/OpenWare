import { lengthSeconds, onsets } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, random, TOLERANCE } from "./support.ts";

test("audio.rhythm-track.bars", async () => {
	const values = random("audio.rhythm-track.bars");
	const [numberOfBars, tempo] = [values.int(1, 3), values.pick([100, 120, 150])];
	const tool = await emptyEditor();
	await tool.run("generate.rhythm-track", { numberOfBars, tempo });
	const audio = await exported(tool);
	// Four beats to the bar.
	const [beats, beat] = [4 * numberOfBars, 60 / tempo];
	expectNear(lengthSeconds(audio), beats * beat, TOLERANCE.length, "length");
	const times = onsets(audio);
	expect(times).toHaveLength(beats);
	times.forEach((time, index) => {
		expectNear(time, index * beat, TOLERANCE.length, `onset ${index + 1}`);
	});
});
