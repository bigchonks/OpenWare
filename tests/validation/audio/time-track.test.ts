import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
	type Tone,
	trackNames,
} from "./support.ts";

/** A tone drawn for `id` with a time track added below it and dragged to 200 % at a drawn time. */
async function toneAtDoubleSpeed(id: string): Promise<{ tool: Editor; tone: Tone }> {
	const values = random(id);
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await tool.run("tracks.add-time");
	expect(trackNames(tool)).toEqual(["tone", "Time Track"]);
	expect(tool.state().tracks[1]?.kind).toBe("time");
	const time = hundredths(values, 0.2, tone.seconds - 0.2);
	await tool.run("track.speed-point", { track: 1, time, speed: 200 });
	return { tool, tone };
}

test("audio.time-track.faster", async () => {
	const { tool, tone } = await toneAtDoubleSpeed("audio.time-track.faster");
	const audio = await exported(tool);
	const length = tone.seconds / 2;
	expectNear(lengthSeconds(audio), length, length * TOLERANCE.aboutLength, "length");
	const frequency = 2 * tone.frequency;
	expectNear(
		zeroCrossingFrequency(audio),
		frequency,
		frequency * TOLERANCE.aboutFrequency,
		"frequency",
	);
});

test("audio.time-track.removed", async () => {
	const { tool, tone } = await toneAtDoubleSpeed("audio.time-track.removed");
	await tool.run("track.delete", { track: 1 });
	expect(trackNames(tool)).toEqual(["tone"]);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});
