import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	TOLERANCE,
	trackNames,
} from "./support.ts";

/** tone.wav with a time track added below it and dragged to 200 % at 0.5 s. */
async function toneAtDoubleSpeed(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await tool.run("tracks.add-time");
	expect(trackNames(tool)).toEqual(["tone", "Time Track"]);
	expect(tool.state().tracks[1]?.kind).toBe("time");
	await tool.run("track.speed-point", { track: 1, time: 0.5, speed: 200 });
	return tool;
}

test("audio.time-track.faster", async () => {
	const tool = await toneAtDoubleSpeed();
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.5, 0.5 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 880, 880 * TOLERANCE.aboutFrequency, "frequency");
});

test("audio.time-track.removed", async () => {
	const tool = await toneAtDoubleSpeed();
	await tool.run("track.delete", { track: 1 });
	expect(trackNames(tool)).toEqual(["tone"]);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});
