import { strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	expectNear,
	exported,
	makeGap,
	makeTone,
	openFiles,
	random,
	setCursor,
	spanName,
	TOLERANCE,
	trackNames,
	wait,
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

test("audio.record.new", async () => {
	const tool = await emptyEditor();
	const input = await feedTestInput(tool, random("audio.record.new"));
	await recordForASecond(tool);
	expect(trackNames(tool)).toEqual(["Audio 1"]);
	const track = waveTrack(tool, 0);
	expect(track.channels, "the recorded track's channels").toBe(2);
	expect(track.clips).toHaveLength(1);
	expectNear(track.clips[0]?.start ?? -1, 0, TOLERANCE.time, "the clip's start");
	expectLength(track.clips[0], ABOUT_ONE_SECOND);
	const audio = await exported(tool);
	expect(audio.channels, "the exported channels").toHaveLength(2);
	expectNear(
		strongestFrequency(audio, "middle half") / input.frequency,
		1,
		TOLERANCE.aboutFrequency,
		"middle-half frequency over Test Input's",
	);
});

test("audio.record.append", async () => {
	const values = random("audio.record.append");
	const gap = makeGap(values);
	const tool = await openFiles(gap.file);
	await feedTestInput(tool, values);
	await recordMono(tool);
	await setCursor(tool, gap.seconds);
	await recordForASecond(tool);
	expect(trackNames(tool), "no track was added").toEqual(["gap"]);
	expect(clipSpans(tool)[0], "gap's own clip").toBe(spanName("gap", 0, gap.seconds));
	const { clips } = waveTrack(tool, 0);
	expect(clips).toHaveLength(2);
	expectNear(clips[1]?.start ?? -1, gap.seconds, TOLERANCE.time, "the new clip's start");
	expectLength(clips[1], ABOUT_ONE_SECOND);
});

test("audio.record.new-track", async () => {
	const values = random("audio.record.new-track");
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await feedTestInput(tool, values);
	await tool.run("track.select", { track: 0 });
	await recordMono(tool);
	await recordForASecond(tool, "transport.record-new-track");
	expect(trackNames(tool)).toEqual(["tone", "Audio 1"]);
	const { clips } = waveTrack(tool, 1);
	expect(clips).toHaveLength(1);
	expectNear(clips[0]?.start ?? -1, 0, TOLERANCE.time, "the recording's start");
	expectLength(clips[0], ABOUT_ONE_SECOND);
	await expectToneUnchanged(tool, tone);
});

test("audio.record.pause", async () => {
	const tool = await emptyEditor();
	await feedTestInput(tool, random("audio.record.pause"));
	await tool.run("transport.record");
	expect(tool.state().transport.state).toBe("recording");
	await wait(tool, 0.5);
	await tool.run("transport.pause");
	expect(tool.state().transport.state, "the status bar reads Paused.").toBe("paused");
	await wait(tool, 1);
	expect(tool.state().transport.state, "still paused after a second").toBe("paused");
	await tool.run("transport.pause");
	expect(tool.state().transport.state, "recording again").toBe("recording");
	await wait(tool, 0.5);
	await tool.run("transport.play");
	expect(tool.state().transport.state).toBe("stopped");
	expect(trackNames(tool)).toHaveLength(1);
	const { clips } = waveTrack(tool, 0);
	expect(clips).toHaveLength(1);
	expectLength(clips[0], [0.8, 1.4]);
});
