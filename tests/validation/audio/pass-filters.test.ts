import { componentDb, lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectNear,
	exported,
	hundredths,
	makeChord,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.pass-filters.high", async () => {
	const chord = makeChord(random("audio.pass-filters.high"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.high-pass", { frequency: 1000, rollOff: 12 });
	const [audio, original] = await Promise.all([exported(tool), decoded(chord.file)]);
	const fall = componentDb(original, 100) - componentDb(audio, 100);
	expect(fall, "fall of the 100 Hz component").toBeGreaterThanOrEqual(30);
	const change = Math.abs(componentDb(audio, 5000) - componentDb(original, 5000));
	expect(change, "change of the 5,000 Hz component").toBeLessThan(1);
});

test("audio.pass-filters.low", async () => {
	const chord = makeChord(random("audio.pass-filters.low"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.low-pass", { frequency: 1000, rollOff: 12 });
	const [audio, original] = await Promise.all([exported(tool), decoded(chord.file)]);
	const fall = componentDb(original, 5000) - componentDb(audio, 5000);
	expect(fall, "fall of the 5,000 Hz component").toBeGreaterThanOrEqual(20);
	const change = Math.abs(componentDb(audio, 100) - componentDb(original, 100));
	expect(change, "change of the 100 Hz component").toBeLessThan(1);

	// 5,000 Hz is 2.3 octaves above the cutoff, so 24 dB an octave takes about 56 dB there.
	const steep = await openFiles(chord.file);
	await selectAll(steep);
	await steep.run("effect.low-pass", { frequency: 1000, rollOff: 24 });
	const steepFall = componentDb(original, 5000) - componentDb(await exported(steep), 5000);
	expect(steepFall, "fall of the 5,000 Hz component at 24 dB an octave").toBeGreaterThanOrEqual(50);
});

test("audio.pass-filters.default", async () => {
	const values = random("audio.pass-filters.default");
	// Near 440 Hz, as the criterion's tone is, since the fall depends on how far below 4,000 Hz it
	// is, and in whole cycles.
	const seconds = hundredths(values, 0.9, 1.5);
	const frequency = Math.round(values.int(410, 470) * seconds) / seconds;
	const tone = makeTone(values, { frequency, seconds });
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.high-pass", { frequency: 4000 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const fall = rmsDb(await decoded(tone.file)) - rmsDb(audio);
	expect(fall, "fall of the RMS").toBeGreaterThanOrEqual(18);
	expect(fall, "fall of the RMS").toBeLessThanOrEqual(25);
});
