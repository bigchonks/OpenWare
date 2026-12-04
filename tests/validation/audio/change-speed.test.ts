import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.change-speed.double", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.change-speed", { speedMultiplier: 2 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 880, 880 * TOLERANCE.frequency, "frequency");
});

test("audio.change-speed.vinyl", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.change-speed", {
		standardVinylRpmFrom: "33 1/3",
		standardVinylRpmTo: "45",
	});
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.741, 0.741 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 594, 594 * TOLERANCE.aboutFrequency, "frequency");
});
