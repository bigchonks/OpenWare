import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	componentChanges,
	db,
	expectNear,
	exported,
	makeChord,
	makeTone,
	openFiles,
	problemAfter,
	random,
	selectAll,
} from "./support.ts";

test("audio.shelf.low", async () => {
	const values = random("audio.shelf.low");
	const chord = makeChord(values);
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.shelf-filter");
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-5);
	expect(change(100), "100 Hz change").toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(1);

	// A track at 16,000 Hz holds only frequencies below a shelf at 10,000 Hz, so all of it falls,
	// unless the tool refuses a frequency the track cannot hold.
	const tone = makeTone(values);
	const slow = await openFiles(tone.file);
	await slow.run("track.rate", { track: 0, rate: 16000 });
	await selectAll(slow);
	const refusal = await problemAfter(slow, () =>
		slow.run("effect.shelf-filter", { frequency: 10000 }),
	);
	const fall = refusal === "" ? 6 : 0;
	const peak = peakDb(await exported(slow), "middle half");
	expectNear(peak, db(tone.amplitude) - fall, 1, "peak below a shelf at 10,000 Hz");
});

test("audio.shelf.high", async () => {
	const chord = makeChord(random("audio.shelf.high"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.shelf-filter", { filterType: "high-shelf" });
	const change = await componentChanges(tool, chord.file);
	expect(change(5000), "5,000 Hz change").toBeLessThanOrEqual(-5);
	expect(change(5000), "5,000 Hz change").toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(100)), "100 Hz change").toBeLessThan(1);
});
