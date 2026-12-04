import { expect, test } from "@openware/e2e";
import { type Audio, isSilent, lengthSeconds, peakDb, sameSamples } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	button,
	choose,
	countSaves,
	dialog,
	expectNear,
	exportAudio,
	fixtureAudio,
	openWith,
	press,
	TOLERANCE,
	type Tool,
	track,
	trackButton,
} from "./support.ts";

function gainSlider(tool: Tool, trackName: string): Locator {
	return track(tool, trackName).getByRole("slider", { name: "Gain", exact: true });
}

async function matchesFixture(audio: Audio, name: string): Promise<boolean> {
	const fixture = await fixtureAudio(name);
	return (
		audio.sampleRate === fixture.sampleRate &&
		audio.channels.length === fixture.channels.length &&
		fixture.channels.every((data, i) => sameSamples(audio.channels[i] ?? new Float32Array(), data))
	);
}

test("audio.mixing.pan-left", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await trackButton(tool, "tone", "tone").click();
	await choose(tool, "Tracks", "Pan", "Left");
	const audio = await exportAudio(page, tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.mixing.gain", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const gain = gainSlider(tool, "tone");
	await gain.focus();
	await gain.press("PageDown");
	await expect(gain).toHaveAttribute("aria-valuetext", "-6.0 dB");
	expectNear(peakDb(await exportAudio(page, tool)), -12.04, TOLERANCE.level, "peak");
});

test("audio.mixing.mute", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await trackButton(tool, "tone", "Mute", 1).click();
	expectNear(peakDb(await exportAudio(page, tool)), -6.02, TOLERANCE.level, "peak");
});

test("audio.mixing.solo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	await trackButton(tool, "gap", "Solo").click();
	const audio = await exportAudio(page, tool);
	expect(audio.channels).toHaveLength(1);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(await matchesFixture(audio, "gap.wav"), "the file matches gap.wav").toBe(true);
});

test("audio.mixing.all-muted", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await press(page, tool, "ControlOrMeta+u");
	await expect(trackButton(tool, "tone", "Mute")).toHaveAttribute("aria-pressed", "true");
	await expect(trackButton(tool, "gap", "Mute")).toHaveAttribute("aria-pressed", "true");
	const saves = countSaves(page);
	await choose(tool, "File", "Export Audio");
	const window = dialog(tool, "Export Audio");
	await expect(window).toBeVisible();
	await button(window, "Export").click();
	await expect(window.getByRole("alert")).toContainText(/muted/i);
	expect(saves(), "files saved").toBe(0);
});
