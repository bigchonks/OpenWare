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

test("audio.change-speed.double", async () => {
	const tone = makeShortTone(random("audio.change-speed.double"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.change-speed", { speedMultiplier: 2 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds / 2, TOLERANCE.length, "length");
	const frequency = 2 * tone.frequency;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
});

test("audio.change-speed.vinyl", async () => {
	const tone = makeShortTone(random("audio.change-speed.vinyl"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.change-speed", {
		standardVinylRpmFrom: "33 1/3",
		standardVinylRpmTo: "45",
	});
	const audio = await exported(tool);
	const speed = 45 / (100 / 3);
	const length = tone.seconds / speed;
	expectNear(lengthSeconds(audio), length, length * TOLERANCE.aboutLength, "length");
	const frequency = tone.frequency * speed;
	expectNear(
		zeroCrossingFrequency(audio),
		frequency,
		frequency * TOLERANCE.aboutFrequency,
		"frequency",
	);
});
