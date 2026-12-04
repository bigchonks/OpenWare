import { rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	expect,
	expectNear,
	exportAudio,
	generate,
	importEach,
	selectAll,
	test,
} from "./support.ts";

test("audio.chirp.default", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await generate(app, "Chirp");
	const audio = await exportAudio(app);
	const start = zeroCrossingFrequency(audio, "first 10 %");
	const end = zeroCrossingFrequency(audio, "last 10 %");
	expectNear(start, 480, 480 * 0.03, "first 10 % frequency");
	expectNear(end, 1275, 1275 * 0.03, "last 10 % frequency");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(10);
});
