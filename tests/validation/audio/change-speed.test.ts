import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { test } from "vitest";
import {
	effectSettings,
	expectNear,
	exported,
	makeShortTone,
	openFiles,
	random,
	select,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.change-speed.double", async () => {
	const tone = makeShortTone(random("audio.change-speed.double"));
	const tool = await openFiles(tone.file);
	// New Length is of what is selected, wherever it starts, and follows the speed as it sets it.
	await select(tool, 0.2, 0.6);
	const typed = (settings: Record<string, unknown>) =>
		effectSettings(tool, "effect.change-speed", { settings });
	const halved = await typed({ newLength: 0.2 });
	expectNear(Number(halved.speedMultiplier), 2, 0.02, "speed that halves the length");
	const { newLength } = await typed({ speedMultiplier: 2 });
	const again = await typed({ newLength });
	expectNear(Number(again.speedMultiplier), 2, 0.02, "speed that gives the length shown for 2");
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
