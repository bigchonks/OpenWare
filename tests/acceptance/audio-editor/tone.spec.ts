import { test } from "@openware/e2e";
import { lengthSeconds, peakDb, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	generate,
	openEditor,
	openWith,
	selectAll,
	setCursor,
	TOLERANCE,
} from "./support.ts";

test("audio.tone.selection", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await generate(tool, "Tone", { "Frequency (Hz)": 1000, "Amplitude (0-1)": 0.5 });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 1000, 1000 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.tone.new-track", async ({ page }) => {
	const tool = await openEditor(page);
	await generate(tool, "Tone", { Duration: "00:00:02.000" });
	await expectTracks(tool, ["Tone"]);
	await expectSpans(tool, "Tone", ["Tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), -1.94, TOLERANCE.level, "peak");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.tone.insert", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await generate(tool, "Tone", { Duration: "00:00:01.000" });
	expectNear(lengthSeconds(await exportAudio(page, tool)), 2, TOLERANCE.length, "length");
});

test("audio.tone.square", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await generate(tool, "Tone", { Waveform: "Square", "Amplitude (0-1)": 0.5 });
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), -6.02, 0.2, "peak");
	expectNear(rmsDb(audio), -6.02, 0.2, "RMS");
});
