import { expect, test } from "@openware/e2e";
import { type Audio, isSilent, sameSamples, strongestFrequency } from "@openware/e2e/audio";
import {
	applyEffect,
	button,
	choose,
	dialog,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
} from "./support.ts";

const VOCODER: [string, ...string[]] = ["Effect", "Distortion and Modulation", "Vocoder"];

const samples = (audio: Audio): Float32Array => audio.channels[0] ?? new Float32Array();

test("audio.vocoder.noise", async ({ page }) => {
	const tool = await openWith(page, "stereo.wav");
	await selectAll(tool);
	await applyEffect(tool, VOCODER, {
		"Amplitude of carrier wave (percent)": 0,
		"Amplitude of white noise (percent)": 100,
	});
	const audio = await exportAudio(page, tool);
	expect(isSilent(audio, "whole", 0)).toBe(false);
	const strongest = strongestFrequency(audio, "whole");
	expect(strongest).toBeGreaterThanOrEqual(300);
	expect(strongest).toBeLessThanOrEqual(600);
});

test("audio.vocoder.mono", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, ...VOCODER);
	await button(dialog(tool, "Vocoder"), "Apply").click();
	await expect(tool.getByRole("alert")).toContainText(/stereo/i);
	await page.keyboard.press("Escape");
	await expect(tool.getByRole("dialog")).toHaveCount(0);
	const audio = await exportAudio(page, tool);
	expect(sameSamples(samples(audio), samples(await fixtureAudio("tone.wav")))).toBe(true);
});
