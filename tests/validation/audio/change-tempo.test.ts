import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { test } from "vitest";
import {
	expectNear,
	exported,
	makeShortTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.change-tempo.double", async () => {
	const tone = makeShortTone(random("audio.change-tempo.double"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.change-tempo", { percentChange: 100 });
	const audio = await exported(tool);
	const length = tone.seconds / 2;
	expectNear(lengthSeconds(audio), length, length * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(
		frequency,
		tone.frequency,
		tone.frequency * TOLERANCE.frequency,
		"middle-half frequency",
	);
});

test("audio.change-tempo.bpm", async () => {
	const tone = makeShortTone(random("audio.change-tempo.bpm"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.change-tempo", { beatsPerMinuteFrom: 120, beatsPerMinuteTo: 60 });
	const audio = await exported(tool);
	const length = tone.seconds * 2;
	expectNear(lengthSeconds(audio), length, length * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(
		frequency,
		tone.frequency,
		tone.frequency * TOLERANCE.frequency,
		"middle-half frequency",
	);
});
