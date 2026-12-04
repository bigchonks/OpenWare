import { lengthSeconds, peakDb, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	generate,
	importEach,
	selectAll,
	setCursor,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.tone.selection", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await generate(app, "Tone", { "Frequency (Hz)": 1000, "Amplitude (0-1)": 0.5 });
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 1000, 1000 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.tone.new-track", async ({ app }) => {
	await generate(app, "Tone", { Duration: "00:00:02.000" });
	await expectTracks(app, ["Tone"]);
	await expectSpans(app, "Tone", ["Tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), -1.94, TOLERANCE.level, "peak");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.tone.insert", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await generate(app, "Tone", { Duration: "00:00:01.000" });
	expectNear(lengthSeconds(await exportAudio(app)), 2, TOLERANCE.length, "length");
});

test("audio.tone.square", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await generate(app, "Tone", { Waveform: "Square", "Amplitude (0-1)": 0.5 });
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), -6.02, 0.2, "peak");
	expectNear(rmsDb(audio), -6.02, 0.2, "RMS");
});
