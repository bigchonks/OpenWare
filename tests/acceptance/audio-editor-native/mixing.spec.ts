import { readdir } from "node:fs/promises";
import { type Audio, isSilent, lengthSeconds, peakDb, sameSamples } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	fixtureAudio,
	importEach,
	outputFolder,
	press,
	setControls,
	settle,
	TOLERANCE,
	test,
	track,
	trackButton,
} from "./support.ts";

function gainSlider(app: App, trackName: string) {
	return track(app, trackName).getByRole("slider", { name: "Gain" });
}

async function matchesFixture(audio: Audio, name: string): Promise<boolean> {
	const fixture = await fixtureAudio(name);
	return (
		audio.sampleRate === fixture.sampleRate &&
		audio.channels.length === fixture.channels.length &&
		fixture.channels.every((data, i) => sameSamples(audio.channels[i] ?? new Float32Array(), data))
	);
}

test("audio.mixing.pan-left", async ({ app }) => {
	await importEach(app, "tone.wav");
	await trackButton(app, "tone", "tone").click();
	await choose(app, "Tracks", "Pan", "Left");
	const audio = await exportAudio(app);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.mixing.gain", async ({ app }) => {
	await importEach(app, "tone.wav");
	const gain = gainSlider(app, "tone");
	await gain.focus();
	await gain.press("PageDown");
	await expect.poll(() => gain.value(), "the Gain slider in dB").toBeCloseTo(-6, 1);
	expectNear(peakDb(await exportAudio(app)), -12.04, TOLERANCE.level, "peak");
});

test("audio.mixing.mute", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await trackButton(app, "tone", "Mute", 1).click();
	expectNear(peakDb(await exportAudio(app)), -6.02, TOLERANCE.level, "peak");
});

test("audio.mixing.solo", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	await trackButton(app, "gap", "Solo").click();
	const audio = await exportAudio(app);
	expect(audio.channels).toHaveLength(1);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(await matchesFixture(audio, "gap.wav"), "the file matches gap.wav").toBe(true);
});

test("audio.mixing.all-muted", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await press(app, "ControlOrMeta+U");
	await expect.poll(() => trackButton(app, "tone", "Mute").isPressed()).toBe(true);
	await expect.poll(() => trackButton(app, "gap", "Mute").isPressed()).toBe(true);
	const folder = await outputFolder("export-muted");
	await choose(app, "File", "Export Audio");
	const window = dialog(app, "Export Audio");
	await window.waitFor("visible");
	await setControls(window, { Folder: folder });
	await button(window, "Export").click();
	const alert = window.getByRole("alert").first();
	await expect
		.poll(async () => `${await alert.name()} ${await alert.text()}`, "the alert's text")
		.toMatch(/muted/i);
	await settle();
	expect(await readdir(folder), "files saved").toEqual([]);
});
