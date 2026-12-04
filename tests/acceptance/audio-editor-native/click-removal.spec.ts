import { peakDb, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

test("audio.click-removal.clicks", async ({ app }) => {
	await importEach(app, "clicks.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Noise Removal and Repair", "Click Removal"]);
	const audio = await exportAudio(app);
	expect(peakDb(audio)).toBeLessThan(-5.5);
	expectNear(rmsDb(audio), -9.03, 0.5, "RMS (dBFS)");
});
