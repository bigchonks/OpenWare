import { expect, test } from "@openware/e2e";
import { rmsDb, sameSamples } from "@openware/e2e/audio";
import {
	applyEffect,
	button,
	choose,
	dialog,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
	selectTime,
} from "./support.ts";

const NOISE_REDUCTION: [string, ...string[]] = [
	"Effect",
	"Noise Removal and Repair",
	"Noise Reduction",
];

test("audio.noise-reduction.reduce", async ({ page }) => {
	const tool = await openWith(page, "noisy.wav");
	await selectTime(page, tool, { track: "noisy", start: 0, end: 0.5 });
	await choose(tool, ...NOISE_REDUCTION);
	const window = dialog(tool, "Noise Reduction");
	await button(window, "Get Noise Profile").click();
	await expect(window).toBeHidden();
	await selectAll(tool);
	await applyEffect(tool, NOISE_REDUCTION, { "Noise reduction (dB)": 12 });
	const audio = await exportAudio(page, tool);
	const noisy = await fixtureAudio("noisy.wav");
	const [noise, tone] = [
		{ start: 0, end: 0.4 },
		{ start: 0.7, end: 1.3 },
	];
	expect(rmsDb(noisy, noise) - rmsDb(audio, noise), "fall of the noise").toBeGreaterThanOrEqual(9);
	expect(Math.abs(rmsDb(audio, tone) - rmsDb(noisy, tone)), "change of the tone").toBeLessThan(1);
});

test("audio.noise-reduction.no-profile", async ({ page }) => {
	const tool = await openWith(page, "noisy.wav");
	await selectAll(tool);
	await choose(tool, ...NOISE_REDUCTION);
	const window = dialog(tool, "Noise Reduction");
	await button(window, "Apply").click();
	await expect(window.getByRole("alert")).toContainText(/noise profile/i);
	await button(window, "Cancel").click();
	await expect(window).toBeHidden();
	const audio = await exportAudio(page, tool);
	const noisy = await fixtureAudio("noisy.wav");
	expect(audio.channels).toHaveLength(1);
	const same = sameSamples(
		audio.channels[0] ?? new Float32Array(),
		noisy.channels[0] ?? new Float32Array(),
	);
	expect(same, "the audio is unchanged").toBe(true);
});
