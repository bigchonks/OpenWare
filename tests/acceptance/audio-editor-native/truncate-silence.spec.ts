import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

const TRUNCATE: [string, ...string[]] = ["Effect", "Special", "Truncate Silence"];

test("audio.truncate-silence.default", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectAll(app);
	await applyEffect(app, TRUNCATE);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1.5, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.truncate-silence.compress", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectAll(app);
	await applyEffect(app, TRUNCATE, {
		Action: "Compress Excess Silence",
		"Compress to (%)": 50,
	});
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2.25, 2.25 * TOLERANCE.aboutLength, "length");
});
