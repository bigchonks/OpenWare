import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	menuItem,
	openWith,
	press,
	setControl,
	TOLERANCE,
	track,
	trackButton,
	trackNames,
} from "./support.ts";

test("audio.track-format.mono", async ({ page }) => {
	const tool = await openWith(page, "stereo.wav");
	await trackButton(tool, "stereo", "stereo").click();
	await choose(tool, "Tracks", "Mix", "Mix Stereo Down to Mono");
	const audio = await exportAudio(page, tool);
	expect(audio.channels, "a default export of mono tracks is mono").toHaveLength(1);
	expectNear(peakDb(audio), -12.04, TOLERANCE.level, "peak");
});

test("audio.track-format.swap", async ({ page }) => {
	const tool = await openWith(page, "stereo.wav");
	await chooseFromTrackMenu(tool, "stereo", ["Swap Stereo Channels"]);
	const audio = await exportAudio(page, tool);
	expect(audio.channels).toHaveLength(2);
	expect(isSilent(audio, "whole", 0), "the left channel is silent").toBe(true);
	expectNear(peakDb(audio, "whole", 1), -6.02, TOLERANCE.level, "right peak");
});

test("audio.track-format.split", async ({ page }) => {
	const tool = await openWith(page, "stereo.wav");
	await chooseFromTrackMenu(tool, "stereo", ["Split Stereo Track"]);
	const audio = await exportAudio(page, tool);
	await expectTracks(tool, ["stereo", "stereo"]);
	await trackButton(tool, "stereo", "Track menu").click();
	await expect(menuItem(tool, "Make Stereo Track"), "both tracks are mono").toBeEnabled();
	await page.keyboard.press("Escape");
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.track-format.join", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await chooseFromTrackMenu(tool, "tone", ["Make Stereo Track"]);
	const audio = await exportAudio(page, tool);
	await expect.poll(async () => (await trackNames(tool)).length).toBe(1);
	const [name = ""] = await trackNames(tool);
	await trackButton(tool, name, "Track menu").click();
	await expect(menuItem(tool, "Swap Stereo Channels"), "the track is stereo").toBeEnabled();
	await page.keyboard.press("Escape");
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expectNear(peakDb(audio, "whole", 1), -6.02, TOLERANCE.level, "right peak");
});

test("audio.track-format.rate", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromTrackMenu(tool, "tone", ["Rate", "22050 Hz"]);
	await expectSpans(tool, "tone", ["tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 220, 220 * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.resample", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await trackButton(tool, "tone", "tone").click();
	await choose(tool, "Tracks", "Resample");
	const window = dialog(tool, "Resample");
	await expect(window).toBeVisible();
	await setControl(window, "New sample rate (Hz)", "22050");
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.render", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	const gain = track(tool, "tone", 1).getByRole("slider", { name: "Gain", exact: true });
	await gain.focus();
	await gain.press("PageDown");
	await expect(gain).toHaveAttribute("aria-valuetext", "-6.0 dB");
	await press(page, tool, "ControlOrMeta+a");
	await choose(tool, "Tracks", "Mix", "Mix and Render");
	await expect.poll(async () => (await trackNames(tool)).length).toBe(1);
	expectNear(peakDb(await exportAudio(page, tool)), -2.5, TOLERANCE.level, "peak");
});
