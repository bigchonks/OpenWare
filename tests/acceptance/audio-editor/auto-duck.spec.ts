import { expect, test } from "@openware/e2e";
import { type Audio, peakDb, sameSamples } from "@openware/e2e/audio";
import {
	applyEffect,
	choose,
	expectNear,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
	selectTime,
	TOLERANCE,
	trackButton,
} from "./support.ts";

const samples = (audio: Audio): Float32Array => audio.channels[0] ?? new Float32Array();

test("audio.auto-duck.duck", async ({ page }) => {
	const tool = await openWith(page, "tone3.wav", "voice.wav");
	await selectTime(page, tool, { track: "tone3", start: 0, end: 3 });
	await applyEffect(tool, ["Effect", "Volume and Compression", "Auto Duck"], {
		"Inner fade down length (seconds)": 0,
		"Inner fade up length (seconds)": 0,
	});
	await trackButton(tool, "voice", "Mute").click();
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio, { start: 1.2, end: 1.8 }), -18, TOLERANCE.aboutLevel, "ducked peak");
	expectNear(peakDb(audio, { start: 0, end: 0.4 }), -6.02, TOLERANCE.level, "peak before");
	expectNear(peakDb(audio, { start: 2.6, end: 3 }), -6.02, TOLERANCE.level, "peak after");
});

test("audio.auto-duck.no-control", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Volume and Compression", "Auto Duck");
	const alert = tool.getByRole("alert");
	await expect(alert).toContainText(/control track/i);
	await expect(alert).toContainText(/below/i);
	await page.keyboard.press("Escape");
	await expect(tool.getByRole("dialog")).toHaveCount(0);
	const audio = await exportAudio(page, tool);
	expect(sameSamples(samples(audio), samples(await fixtureAudio("tone.wav")))).toBe(true);
});
