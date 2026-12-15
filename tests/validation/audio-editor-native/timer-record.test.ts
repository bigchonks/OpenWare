import { decodeAudio, lengthSeconds, strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	emptyEditor,
	expectNear,
	random,
	TOLERANCE,
	trackNames,
	wait,
	waveTrack,
} from "../audio/support.ts";
import { ABOUT_ONE_SECOND, feedTestInput } from "./support.ts";

test("audio.timer-record.export", async () => {
	const tool = await emptyEditor();
	const input = await feedTestInput(tool, random("audio.timer-record.export"));
	await tool.run("transport.timer-record", {
		start: 2,
		duration: 1,
		automaticExport: { name: "timed.wav" },
	});
	expect(tool.state().timer, "counting down to the start").toBe("waiting");
	await wait(tool, 1.5);
	expect(trackNames(tool), "tracks before the start").toEqual([]);
	await wait(tool, 1);
	expect(tool.state().timer, "recording after the start").toBe("recording");
	await wait(tool, 1);
	expect(tool.state().timer, "the timer recording has ended").toBeNull();
	expect(tool.state().transport.state).toBe("stopped");
	const file = await tool.save({ format: "timer", name: "timed.wav" });
	expect(file.name, "the exported file").toBe("timed.wav");
	const audio = await decodeAudio(file.bytes);
	expect(lengthSeconds(audio), "seconds recorded").toBeGreaterThanOrEqual(ABOUT_ONE_SECOND[0]);
	expect(lengthSeconds(audio), "seconds recorded").toBeLessThanOrEqual(ABOUT_ONE_SECOND[1]);
	expectNear(
		strongestFrequency(audio, "whole") / input.frequency,
		1,
		TOLERANCE.aboutFrequency,
		`frequency over Test Input's ${input.frequency.toFixed(1)} Hz`,
	);
	expect(trackNames(tool), "the recorded track").toHaveLength(1);
	expect(waveTrack(tool, 0).clips.length, "clips on the recorded track").toBeGreaterThan(0);
});

test("audio.timer-record.cancel", async () => {
	const tool = await emptyEditor();
	await feedTestInput(tool, random("audio.timer-record.cancel"));
	await tool.run("transport.timer-record", { start: 10, duration: 1 });
	expect(tool.state().timer, "counting down to the start").toBe("waiting");
	await tool.run("timer.cancel");
	expect(tool.state().timer, "the progress dialog has closed").toBeNull();
	await wait(tool, 11.5);
	expect(trackNames(tool), "tracks once the planned start has passed").toEqual([]);
});
