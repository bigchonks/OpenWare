import { expect, test } from "@openware/e2e";
import {
	type Audio,
	lengthSeconds,
	rmsDb,
	sameSamples,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import { expectNear, exportAudio, fixtureAudio, openWith, TOLERANCE } from "./support.ts";

function expectMatches(actual: Audio, expected: Audio): void {
	expect(actual.sampleRate).toBe(expected.sampleRate);
	expect(actual.channels).toHaveLength(expected.channels.length);
	for (const [i, samples] of expected.channels.entries()) {
		const same = sameSamples(actual.channels[i] ?? new Float32Array(), samples);
		expect(same, `channel ${i} matches sample for sample`).toBe(true);
	}
}

const LOSSY = [
	{
		format: "MP3 Files",
		settings: { "Bit Rate Mode": "Constant", Quality: "128 kbps" },
		decoded: "mp3",
	},
	{ format: "Ogg Vorbis Files", settings: {}, decoded: "ogg-vorbis" },
	{ format: "Opus Files", settings: {}, decoded: "ogg-opus" },
] as const;

test("audio.export-formats.flac", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const audio = await exportAudio(page, tool, { format: "FLAC Files" });
	expect(audio.format).toBe("flac");
	expectMatches(audio, await fixtureAudio("tone.wav"));
});

test("audio.export-formats.aiff", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const audio = await exportAudio(page, tool, {
		format: "Other uncompressed files",
		settings: { Header: "AIFF (Apple/SGI)", Encoding: "Signed 16-bit PCM" },
	});
	expect(audio.format).toBe("aiff");
	expect(audio.encoding).toBe("pcm16");
	expectMatches(audio, await fixtureAudio("tone.wav"));
});

test("audio.export-formats.lossy", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	for (const { format, settings, decoded } of LOSSY) {
		const audio = await exportAudio(page, tool, { format, settings });
		expect(audio.format).toBe(decoded);
		expectNear(lengthSeconds(audio), 1, TOLERANCE.aboutLength, `${format} length`);
		const frequency = zeroCrossingFrequency(audio);
		expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, `${format} frequency`);
		expectNear(rmsDb(audio), -9, TOLERANCE.aboutLevel, `${format} RMS`);
		if (decoded === "ogg-opus") expect(audio.sampleRate).toBe(48_000);
	}
});
