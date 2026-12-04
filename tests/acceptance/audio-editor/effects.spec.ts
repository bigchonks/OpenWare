import { expect, test } from "@openware/e2e";
import { type Audio, clippedSamples, peakDb, sameSamples } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	applyEffect,
	button,
	choose,
	dialog,
	expectNear,
	expectStatus,
	exportAudio,
	fixtureAudio,
	menuItem,
	openWith,
	press,
	selectAll,
	setControl,
	TOLERANCE,
	type Tool,
} from "./support.ts";

const AMPLIFY: [string, ...string[]] = ["Effect", "Volume and Compression", "Amplify"];

async function openAmplify(tool: Tool): Promise<Locator> {
	await choose(tool, ...AMPLIFY);
	const window = dialog(tool, "Amplify");
	await expect(window).toBeVisible();
	return window;
}

async function numberIn(scope: Locator, name: string): Promise<number> {
	return Number(await scope.getByRole("spinbutton", { name, exact: true }).inputValue());
}

function expectMatches(actual: Audio, expected: Audio): void {
	expect(actual.sampleRate).toBe(expected.sampleRate);
	expect(actual.channels).toHaveLength(expected.channels.length);
	for (const [i, samples] of expected.channels.entries()) {
		const same = sameSamples(actual.channels[i] ?? new Float32Array(), samples);
		expect(same, `channel ${i} matches sample for sample`).toBe(true);
	}
}

test("audio.effects.amplify", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, AMPLIFY, { "Amplification (dB)": 6 });
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio)).toBe(0);
});

test("audio.effects.new-peak", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	const window = await openAmplify(tool);
	await expect.poll(() => numberIn(window, "Amplification (dB)")).toBeCloseTo(6.021, 3);
	await setControl(window, "New Peak Amplitude (dB)", -12);
	await expect.poll(() => numberIn(window, "Amplification (dB)")).toBeCloseTo(-5.979, 3);
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	expectNear(peakDb(await exportAudio(page, tool)), -12, TOLERANCE.level, "peak");
});

test("audio.effects.clipping", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	const window = await openAmplify(tool);
	await setControl(window, "Amplification (dB)", 10);
	await expect(button(window, "Apply")).toBeDisabled();
	await setControl(window, "Allow clipping", true);
	await expect(button(window, "Apply")).toBeEnabled();
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio)).toBeGreaterThan(0);
});

test("audio.effects.nothing-selected", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await choose(tool, ...AMPLIFY);
	const notice = dialog(tool, "No audio selected");
	await expect(notice).toContainText("Amplify");
	await expect(notice).toContainText("Ctrl + A");
	await button(notice, "OK").click();
	await expect(notice).toBeHidden();
	expectNear(peakDb(await exportAudio(page, tool)), -6.02, TOLERANCE.level, "peak");
});

test("audio.effects.repeat", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, AMPLIFY, { "Amplification (dB)": -6 });
	await press(page, tool, "ControlOrMeta+R");
	await button(tool, "Effect").click();
	await expect(menuItem(tool, "Repeat Amplify")).toBeVisible();
	await page.keyboard.press("Escape");
	expectNear(peakDb(await exportAudio(page, tool)), -18.06, TOLERANCE.level, "peak");
});

test("audio.effects.undo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, AMPLIFY, { "Amplification (dB)": 6 });
	await press(page, tool, "ControlOrMeta+Z");
	expectMatches(await exportAudio(page, tool), await fixtureAudio("tone.wav"));
});

test("audio.effects.presets", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	const window = await openAmplify(tool);
	await setControl(window, "Amplification (dB)", -6);
	await button(window, "Presets and settings").click();
	await menuItem(tool, "Save Preset").click();
	const naming = dialog(tool, "Save Preset");
	await naming.getByRole("textbox").fill("Quieter");
	await button(naming, "OK").click();
	await expect(naming).toBeHidden();
	await button(window, "Cancel").click();
	await expect(window).toBeHidden();
	const again = await openAmplify(tool);
	await button(again, "Presets and settings").click();
	await menuItem(tool, "User Presets").click();
	await menuItem(tool, "Quieter").click();
	await expect.poll(() => numberIn(again, "Amplification (dB)")).toBeCloseTo(-6, 1);
});

test("audio.effects.preview", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	const window = await openAmplify(tool);
	await setControl(window, "Amplification (dB)", -6);
	await button(window, "Preview").click();
	await expectStatus(tool, "Playing.");
	await expectStatus(tool, "Stopped.");
	await button(window, "Cancel").click();
	await expect(window).toBeHidden();
	expectNear(peakDb(await exportAudio(page, tool)), -6.02, TOLERANCE.level, "peak");
});
