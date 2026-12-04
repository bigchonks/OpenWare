import { expect, test } from "@openware/e2e";
import { type Audio, componentDb, sameSamples } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	applyEffect,
	choose,
	chooseFromTrackMenu,
	dialog,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
	type Tool,
} from "./support.ts";

/** Imports chord.wav in Spectrogram view with all of it selected from `low` to `high` Hz. */
async function chordBand(page: Page, low: number, high: number): Promise<Tool> {
	const tool = await openWith(page, "chord.wav");
	await chooseFromTrackMenu(tool, "chord", ["Spectrogram"]);
	await selectAll(tool);
	await choose(tool, "View", "Toolbars", "Spectral Selection Toolbar");
	for (const [name, hz] of [
		["Low frequency", low],
		["High frequency", high],
	] as const) {
		const field = tool.getByRole("textbox", { name, exact: true });
		await field.fill(String(hz));
		await field.press("Enter");
	}
	return tool;
}

/** How much a frequency's component changed from chord.wav to `audio`, in dB. */
async function componentChange(audio: Audio, hz: number): Promise<number> {
	return componentDb(audio, hz) - componentDb(await fixtureAudio("chord.wav"), hz);
}

test("audio.spectral-edit.delete", async ({ page }) => {
	const tool = await chordBand(page, 50, 200);
	await choose(tool, "Effect", "Spectral Tools", "Spectral Delete");
	const audio = await exportAudio(page, tool);
	expect(await componentChange(audio, 100), "the 100 Hz component's change").toBeLessThanOrEqual(
		-20,
	);
	expect(
		Math.abs(await componentChange(audio, 5000)),
		"the 5,000 Hz component's change",
	).toBeLessThan(1);
});

test("audio.spectral-edit.eq", async ({ page }) => {
	const tool = await chordBand(page, 50, 200);
	await applyEffect(tool, ["Effect", "Spectral Tools", "Spectral Edit Parametric EQ"], {
		"Gain (dB)": -12,
	});
	const audio = await exportAudio(page, tool);
	const low = await componentChange(audio, 100);
	expect(low, "the 100 Hz component's change").toBeLessThanOrEqual(-9);
	expect(low, "the 100 Hz component's change").toBeGreaterThanOrEqual(-15);
	expect(
		Math.abs(await componentChange(audio, 5000)),
		"the 5,000 Hz component's change",
	).toBeLessThan(1);
});

test("audio.spectral-edit.none", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Spectral Tools", "Spectral Edit Parametric EQ");
	const message = dialog(tool, "Spectral Tools");
	await expect(message).toContainText(/spectral selection/i);
	await message.press("Escape");
	await expect(message).toBeHidden();
	const [audio, original] = [await exportAudio(page, tool), await fixtureAudio("chord.wav")];
	expect(audio.channels).toHaveLength(original.channels.length);
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the audio is unchanged",
	).toBe(true);
});
