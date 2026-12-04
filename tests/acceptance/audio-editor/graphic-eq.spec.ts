import { expect, test } from "@openware/e2e";
import { componentDb } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
	type Tool,
} from "./support.ts";

/** A slider's value, from a native range input or aria-valuenow. */
function readValue(slider: Element): number {
	const value =
		slider.tagName === "INPUT"
			? (slider as HTMLInputElement).value
			: slider.getAttribute("aria-valuenow");
	return Number(value) + 0;
}

async function sliderValues(sliders: Locator): Promise<number[]> {
	return Promise.all((await sliders.all()).map((slider) => slider.evaluate(readValue)));
}

/** Opens Graphic EQ and lowers its 100 Hz band to -12 dB with the arrow keys. */
async function openWithBassCut(tool: Tool): Promise<Locator> {
	await choose(tool, "Effect", "EQ and Filters", "Graphic EQ");
	const window = dialog(tool, "Graphic EQ");
	await expect(window).toBeVisible();
	const band = window.getByRole("slider", { name: "100 Hz", exact: true });
	for (let step = 0; step < 12; step++) await band.press("ArrowDown");
	await expect.poll(() => sliderValues(band)).toEqual([-12]);
	return window;
}

test("audio.graphic-eq.band", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	const window = await openWithBassCut(tool);
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-9);
	expect(change(100)).toBeGreaterThanOrEqual(-13);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});

test("audio.graphic-eq.flatten", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	const window = await openWithBassCut(tool);
	await button(window, "Flatten").click();
	await expect.poll(() => sliderValues(window.getByRole("slider"))).toEqual(new Array(31).fill(0));
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(Math.abs(change(100))).toBeLessThan(0.5);
	expect(Math.abs(change(5000))).toBeLessThan(0.5);
});
