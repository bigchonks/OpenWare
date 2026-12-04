import {
	clippedSamples,
	decodeAudio,
	isSilent,
	lengthSeconds,
	peakDb,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import {
	expect,
	expectNear,
	exportAudio,
	exportFile,
	importEach,
	selectTime,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.export.tone", async ({ app }) => {
	await importEach(app, "tone.wav");
	const file = await exportFile(app);
	expect(file.name).toBe("tone.wav");
	const audio = await decodeAudio(file.bytes);
	expect(audio.format).toBe("wav");
	expect(audio.channels).toHaveLength(1);
	expect(audio.encoding).toBe("pcm16");
	expect(audio.sampleRate).toBe(44100);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.export.mix", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	const audio = await exportAudio(app);
	expect(audio.channels).toHaveLength(1);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBeGreaterThan(0);
});

test("audio.export.stereo", async ({ app }) => {
	await importEach(app, "stereo.wav");
	const audio = await exportAudio(app);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.export.selection", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 2.5, end: 3 });
	const audio = await exportAudio(app, { range: "Current selection" });
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.export.format", async ({ app }) => {
	await importEach(app, "tone.wav");
	const audio = await exportAudio(app, {
		encoding: "Signed 24-bit PCM",
		sampleRate: "22050 Hz",
	});
	expect(audio.format).toBe("wav");
	expect(audio.encoding).toBe("pcm24");
	expect(audio.sampleRate).toBe(22050);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});
