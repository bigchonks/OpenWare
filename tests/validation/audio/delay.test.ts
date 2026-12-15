import { lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { test } from "vitest";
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

test("audio.delay.default", async () => {
	const tone = makeTone(random("audio.delay.default"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.delay");
	const audio = await exported(tool);
	// Five echoes 0.3 s apart, each 6 dB below the one before: the last 0.25 s holds only the fifth.
	const end = tone.seconds + 1.5;
	const tail = { start: end - 0.25, end };
	expectNear(lengthSeconds(audio), end, TOLERANCE.length, "length");
	expectNear(
		peakDb(audio, tail),
		db(tone.amplitude) - 30,
		TOLERANCE.aboutLevel,
		"peak of the tail",
	);
	const { frequency } = tone;
	expectNear(
		zeroCrossingFrequency(audio, tail),
		frequency,
		frequency * TOLERANCE.frequency,
		"tail frequency",
	);
});

test("audio.delay.fixed", async () => {
	const tone = makeTone(random("audio.delay.fixed"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.delay", { allowDurationToChange: false });
	expectNear(lengthSeconds(await exported(tool)), tone.seconds, TOLERANCE.length, "length");
});
