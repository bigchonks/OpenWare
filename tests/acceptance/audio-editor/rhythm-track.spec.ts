import { expect, test } from "@openware/e2e";
import { lengthSeconds, onsets } from "@openware/e2e/audio";
import { expectNear, exportAudio, generate, openEditor, TOLERANCE } from "./support.ts";

test("audio.rhythm-track.bars", async ({ page }) => {
	const tool = await openEditor(page);
	await generate(tool, "Rhythm Track", { "Number of bars": 2 });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 4, TOLERANCE.length, "length (s)");
	const times = onsets(audio);
	expect(times).toHaveLength(8);
	times.forEach((time, beat) => {
		expectNear(time, beat * 0.5, TOLERANCE.length, `onset ${beat + 1} (s)`);
	});
});
