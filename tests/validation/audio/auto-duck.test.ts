import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	decoded,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	joined,
	makeTone,
	openFiles,
	problemAfter,
	random,
	select,
	selectAll,
	silence,
	sine,
	TOLERANCE,
	wavFile,
} from "./support.ts";

test("audio.auto-duck.duck", async () => {
	const values = random("audio.auto-duck.duck");
	// voice.wav as it is made, with the voice drawn: silence, a second or so of 1,000 Hz, silence.
	const [starts, lasts] = [hundredths(values, 0.9, 1.2), hundredths(values, 0.8, 1.2)];
	const ends = starts + lasts;
	const seconds = Math.round((ends + hundredths(values, 1, 1.2)) * 100) / 100;
	const voice = wavFile(
		"voice.wav",
		joined(silence(starts), sine(1000, lasts, 0.5), silence(seconds - ends)),
	);
	const tone = makeTone(values, { seconds }, "tone3.wav");
	const tool = await openFiles(tone.file, voice);
	await select(tool, 0, seconds, [0]);
	await tool.run("effect.auto-duck", { innerFadeDownLength: 0, innerFadeUpLength: 0 });
	await tool.run("track.mute", { track: 1, on: true });
	const audio = await exported(tool);
	const level = db(tone.amplitude);
	const ducked = { start: starts + 0.2, end: ends - 0.2 };
	expectNear(peakDb(audio, ducked), level - 12, TOLERANCE.aboutLevel, "ducked peak");
	const before = { start: 0, end: starts - 0.6 };
	expectNear(peakDb(audio, before), level, TOLERANCE.level, "peak before");
	const after = { start: ends + 0.6, end: seconds };
	expectNear(peakDb(audio, after), level, TOLERANCE.level, "peak after");
});

test("audio.auto-duck.no-control", async () => {
	const tone = makeTone(random("audio.auto-duck.no-control"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	const problem = await problemAfter(tool, () => tool.run("effect.auto-duck"));
	expect(problem).toMatch(/control track/i);
	expect(problem).toMatch(/below/i);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});
