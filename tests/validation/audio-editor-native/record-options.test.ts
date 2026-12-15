import {
	type Audio,
	decodeAudio,
	isSilent,
	lengthSeconds,
	peakDb,
	strongestFrequency,
} from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	type Editor,
	emptyEditor,
	expectNear,
	makeGap,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
	trackNames,
	waveTrack,
} from "../audio/support.ts";
import {
	ABOUT_ONE_SECOND,
	expectLength,
	expectToneUnchanged,
	feedTestInput,
	recordForASecond,
	recordMono,
} from "./support.ts";

/** What Test Output was sent during the last recording. */
async function heard(tool: Editor): Promise<Audio> {
	return decodeAudio((await tool.save({ format: "output" })).bytes);
}

test("audio.record-options.naming", async () => {
	const tool = await emptyEditor();
	await feedTestInput(tool, random("audio.record-options.naming"));
	await tool.run("preferences.set", { customTrackName: true, with: "Take", trackNumber: true });
	await recordForASecond(tool);
	expect(trackNames(tool)).toEqual(["Take_1"]);
});

test("audio.record-options.overdub", async () => {
	const values = random("audio.record-options.overdub");
	const gap = makeGap(values);
	const tool = await openFiles(gap.file);
	await feedTestInput(tool, values);
	await tool.run("transport.hear-other-tracks", { on: true });
	await recordForASecond(tool, "transport.record-new-track");
	const first = await heard(tool);
	// The gap's playback.
	const peak = db(gap.amplitude);
	expectNear(peakDb(first), peak, TOLERANCE.aboutLevel, "peak sent during the first recording");
	expectNear(
		strongestFrequency(first, "whole") / gap.frequency,
		1,
		TOLERANCE.aboutFrequency,
		"frequency sent during the first recording over the gap's",
	);
	await tool.run("transport.hear-other-tracks", { on: false });
	await tool.run("cursor.project-start");
	await recordForASecond(tool, "transport.record-new-track");
	const second = await heard(tool);
	const length = lengthSeconds(second);
	expect(length, "seconds of output during the second recording").toBeGreaterThanOrEqual(
		ABOUT_ONE_SECOND[0],
	);
	expect(length, "seconds of output during the second recording").toBeLessThanOrEqual(
		ABOUT_ONE_SECOND[1],
	);
	expect(isSilent(second), "Test Output is silent during the second recording").toBe(true);
});

test("audio.record-options.new-track", async () => {
	const values = random("audio.record-options.new-track");
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await feedTestInput(tool, values);
	await tool.run("track.select", { track: 0 });
	await recordMono(tool);
	await tool.run("preferences.set", { recordOnANewTrack: true });
	await recordForASecond(tool);
	const names = trackNames(tool);
	expect(names).toHaveLength(2);
	expect(names[0], "the first track").toBe("tone");
	const { clips } = waveTrack(tool, 1);
	expect(clips, "clips on the new track").toHaveLength(1);
	expectLength(clips[0], ABOUT_ONE_SECOND);
	await expectToneUnchanged(tool, tone);
});
