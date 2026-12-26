import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.adjustable-fade.partial", async () => {
	const values = random("audio.adjustable-fade.partial");
	const tone = makeTone(values);
	const start = values.int(30, 70);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.adjustable-fade", { fadeType: "fade-up", start, end: 100 });
	const audio = await exported(tool);
	const end = lengthSeconds(audio);
	const first = db((tone.amplitude * start) / 100);
	expectNear(
		peakDb(audio, { start: 0, end: 0.01 }),
		first,
		TOLERANCE.aboutLevel,
		"first 10 ms peak",
	);
	expectNear(
		peakDb(audio, { start: end - 0.01 }),
		db(tone.amplitude),
		TOLERANCE.aboutLevel,
		"last 10 ms peak",
	);
	await selectAll(tool);
	await tool.run("effect.adjustable-fade", { fadeType: "fade-down" });
	const down = await exported(tool);
	const opening = peakDb(down, { start: 0, end: 0.01 });
	expectNear(opening, first, TOLERANCE.aboutLevel, "first 10 ms peak after Fade Down");
	const closing = peakDb(down, { start: end - 0.01 });
	expect(closing, "last 10 ms peak after Fade Down").toBeLessThan(db(tone.amplitude) - 20);
});

test("audio.adjustable-fade.preset", async () => {
	const tone = makeTone(random("audio.adjustable-fade.preset"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.adjustable-fade", { handyPresets: "linear-out" });
	const audio = await exported(tool);
	// A linear fade out keeps a share of the level whose mean square over the first tenth is (1 - 0.9³) / 0.3.
	const first = db(tone.amplitude / Math.SQRT2) + 10 * Math.log10((1 - 0.9 ** 3) / 0.3);
	expectNear(rmsDb(audio, "first 10 %"), first, TOLERANCE.aboutLevel, "first 10 % RMS");
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN), "last sample").toBeLessThanOrEqual(
		0.001,
	);
});
