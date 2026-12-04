import { lengthSeconds, onsets } from "@openware/e2e/audio";
import { expect, expectNear, exportAudio, generate, TOLERANCE, test } from "./support.ts";

test("audio.rhythm-track.bars", async ({ app }) => {
	await generate(app, "Rhythm Track", { "Number of bars": 2 });
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 4, TOLERANCE.length, "length (s)");
	const times = onsets(audio);
	expect(times).toHaveLength(8);
	times.forEach((time, beat) => {
		expectNear(time, beat * 0.5, TOLERANCE.length, `onset ${beat + 1} (s)`);
	});
});
