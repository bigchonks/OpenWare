import { type Audio, decodeAudio, strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	emptyEditor,
	expectNear,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
	wait,
} from "../audio/support.ts";

/** The span in seconds from the first to the last sample of the first channel louder than -30 dBFS. */
function sounding(audio: Audio): { start: number; end: number } {
	const data = audio.channels[0] ?? new Float32Array();
	const loud = (sample: number) => Math.abs(sample) >= 10 ** (-30 / 20);
	const first = data.findIndex(loud);
	if (first < 0) throw new Error("the device received only silence");
	return {
		start: first / audio.sampleRate,
		end: (data.findLastIndex(loud) + 1) / audio.sampleRate,
	};
}

test("audio.devices.list", async () => {
	const tool = await emptyEditor();
	const { devices } = tool.state();
	expect(devices?.playback, "Audio Setup > Playback Device").toContain("Test Output");
	expect(devices?.playbackDevice, "the chosen playback device").toBe("Test Output");
	expect(devices?.recording, "Audio Setup > Recording Device").toContain("Test Input");
	expect(devices?.recordingDevice, "the chosen recording device").toBe("Test Input");
});

test("audio.devices.output", async () => {
	const tone = makeTone(random("audio.devices.output"));
	const tool = await openFiles(tone.file);
	await tool.run("transport.play");
	await wait(tool, tone.seconds + 0.5);
	expect(tool.state().transport.state, "playback has ended").toBe("stopped");
	const heard = await decodeAudio((await tool.save({ format: "output" })).bytes);
	const span = sounding(heard);
	const seconds = span.end - span.start;
	expectNear(
		seconds,
		tone.seconds,
		tone.seconds * TOLERANCE.aboutLength,
		"seconds of tone received",
	);
	expectNear(
		strongestFrequency(heard, span) / tone.frequency,
		1,
		TOLERANCE.aboutFrequency,
		`frequency received over the tone's ${tone.frequency.toFixed(1)} Hz`,
	);
});

test("audio.devices.rescan", async () => {
	const tool = await emptyEditor();
	await tool.run("devices.plug", { name: "Test Output 2", kind: "playback" });
	expect(tool.state().devices?.playback, "listed before a rescan").not.toContain("Test Output 2");
	await tool.run("devices.rescan");
	expect(tool.state().devices?.playback, "Audio Setup > Playback Device").toContain(
		"Test Output 2",
	);
});
