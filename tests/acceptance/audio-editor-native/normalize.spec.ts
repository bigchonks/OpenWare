import { isSilent, peakDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

const NORMALIZE: [string, ...string[]] = ["Effect", "Volume and Compression", "Normalize"];

test("audio.normalize.peak", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, NORMALIZE);
	expectNear(peakDb(await exportAudio(app)), -1, TOLERANCE.level, "peak");
});

test("audio.normalize.channels", async ({ app }) => {
	await importEach(app, "stereo.wav");
	await selectAll(app);
	await applyEffect(app, NORMALIZE, {
		"Peak amplitude (dB)": -3,
		"Normalize stereo channels independently": true,
	});
	const audio = await exportAudio(app);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -3, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "right channel silent").toBe(true);
});
