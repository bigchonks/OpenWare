import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	expect,
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	importEach,
	input,
	menuItem,
	press,
	setControl,
	settle,
	TOLERANCE,
	test,
	track,
	trackButton,
	trackNames,
} from "./support.ts";

/** Opens a track's Track menu, expects `item` there and enabled, and closes the menu. */
async function expectEnabledInTrackMenu(app: App, trackName: string, item: string): Promise<void> {
	await trackButton(app, trackName, "Track menu").click();
	await expect.poll(() => menuItem(app, item).isEnabled(), `${item} is enabled`).toBe(true);
	await input.press("Escape");
	await settle();
}

test("audio.track-format.mono", async ({ app }) => {
	await importEach(app, "stereo.wav");
	await trackButton(app, "stereo", "stereo").click();
	await choose(app, "Tracks", "Mix", "Mix Stereo Down to Mono");
	const audio = await exportAudio(app);
	expect(audio.channels, "a default export of mono tracks is mono").toHaveLength(1);
	expectNear(peakDb(audio), -12.04, TOLERANCE.level, "peak");
});

test("audio.track-format.swap", async ({ app }) => {
	await importEach(app, "stereo.wav");
	await chooseFromTrackMenu(app, "stereo", ["Swap Stereo Channels"]);
	const audio = await exportAudio(app);
	expect(audio.channels).toHaveLength(2);
	expect(isSilent(audio, "whole", 0), "the left channel is silent").toBe(true);
	expectNear(peakDb(audio, "whole", 1), -6.02, TOLERANCE.level, "right peak");
});

test("audio.track-format.split", async ({ app }) => {
	await importEach(app, "stereo.wav");
	await chooseFromTrackMenu(app, "stereo", ["Split Stereo Track"]);
	const audio = await exportAudio(app);
	await expectTracks(app, ["stereo", "stereo"]);
	// Make Stereo Track is enabled only for a mono track with a mono track below it.
	await expectEnabledInTrackMenu(app, "stereo", "Make Stereo Track");
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.track-format.join", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await chooseFromTrackMenu(app, "tone", ["Make Stereo Track"]);
	const audio = await exportAudio(app);
	await expect.poll(async () => (await trackNames(app)).length).toBe(1);
	const [name = ""] = await trackNames(app);
	// Swap Stereo Channels is in the Track menu of a stereo track only.
	await expectEnabledInTrackMenu(app, name, "Swap Stereo Channels");
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expectNear(peakDb(audio, "whole", 1), -6.02, TOLERANCE.level, "right peak");
});

test("audio.track-format.rate", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromTrackMenu(app, "tone", ["Rate", "22050 Hz"]);
	await expectSpans(app, "tone", ["tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 220, 220 * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.resample", async ({ app }) => {
	await importEach(app, "tone.wav");
	await trackButton(app, "tone", "tone").click();
	await choose(app, "Tracks", "Resample");
	const window = dialog(app, "Resample");
	await window.waitFor("visible");
	await setControl(window, "New sample rate (Hz)", "22050");
	await button(window, "OK").click();
	await window.waitFor("hidden");
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.render", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	const gain = track(app, "tone", 1).getByRole("slider", { name: "Gain" });
	await gain.focus();
	await gain.press("PageDown");
	await expect.poll(() => gain.value(), "the second track's Gain in dB").toBeCloseTo(-6, 1);
	await press(app, "ControlOrMeta+A");
	await choose(app, "Tracks", "Mix", "Mix and Render");
	await expect.poll(async () => (await trackNames(app)).length).toBe(1);
	expectNear(peakDb(await exportAudio(app)), -2.5, TOLERANCE.level, "peak");
});
