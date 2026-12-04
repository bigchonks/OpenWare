import { lengthSeconds, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	chooseFiles,
	dialog,
	expect,
	expectNear,
	expectTracks,
	exportAudio,
	fixtureAudio,
	setControls,
	TOLERANCE,
	test,
} from "./support.ts";

/** Imports tone.raw as mono signed 16-bit little-endian PCM at `sampleRate`. */
async function importRaw(app: App, sampleRate: number): Promise<void> {
	await choose(app, "File", "Import", "Raw Data");
	await chooseFiles(app, ["tone.raw"]);
	const window = dialog(app, "Import Raw Data");
	await window.waitFor("visible");
	await setControls(window, {
		Encoding: "Signed 16-bit PCM",
		"Byte order": "Little-endian",
		Channels: "1 Channel (Mono)",
		"Sample rate (Hz)": sampleRate,
	});
	await button(window, "Import").click();
	await window.waitFor("hidden");
	await expectTracks(app, ["tone"]);
}

test("audio.raw-import.pcm", async ({ app }) => {
	await importRaw(app, 44100);
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(tone.channels.length);
	expect(audio.sampleRate).toBe(tone.sampleRate);
	expect(sameSamples(audio.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
		true,
	);
});

test("audio.raw-import.rate", async ({ app }) => {
	await importRaw(app, 22050);
	const audio = await exportAudio(app, { sampleRate: "44100 Hz" });
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 220, 220 * TOLERANCE.aboutFrequency, "frequency");
});
