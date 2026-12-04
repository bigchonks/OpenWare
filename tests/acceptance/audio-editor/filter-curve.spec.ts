import { expect, test } from "@openware/e2e";
import { componentDb } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	drag,
	exportAudio,
	fixtureAudio,
	menuItem,
	openWith,
	selectAll,
	type Tool,
} from "./support.ts";

/** The curve's frequency axis: logarithmic from 20 Hz to 20,000 Hz. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 20_000;

/** A slider's value, from a native range input or aria-valuenow. */
function readValue(slider: Element): number {
	const value =
		slider.tagName === "INPUT"
			? (slider as HTMLInputElement).value
			: slider.getAttribute("aria-valuenow");
	return Number(value);
}

async function openFilterCurve(tool: Tool): Promise<Locator> {
	await choose(tool, "Effect", "EQ and Filters", "Filter Curve EQ");
	const window = dialog(tool, "Filter Curve EQ");
	await expect(window).toBeVisible();
	return window;
}

async function apply(window: Locator): Promise<void> {
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
}

test("audio.filter-curve.preset", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	const window = await openFilterCurve(tool);
	await button(window, "Presets and settings").click();
	await menuItem(tool, "Factory Presets").click();
	await menuItem(tool, "Telephone").click();
	await apply(window);
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-10);
	expect(change(5000)).toBeLessThanOrEqual(-10);
});

test("audio.filter-curve.point", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	const window = await openFilterCurve(tool);
	await button(window, "Flatten").click();
	const curve = window.getByRole("group", { name: "Filter curve", exact: true });
	const box = await curve.boundingBox();
	if (box === null) throw new Error("the filter curve is not visible");
	const top = await window.getByRole("slider", { name: "+ dB", exact: true }).evaluate(readValue);
	const bottom = await window
		.getByRole("slider", { name: "- dB", exact: true })
		.evaluate(readValue);
	const x = (hz: number) =>
		box.x + (box.width * Math.log(hz / LOWEST_HZ)) / Math.log(HIGHEST_HZ / LOWEST_HZ);
	const y = (db: number) => box.y + (box.height * (top - db)) / (top - bottom);
	await page.mouse.click(x(1000), y(0));
	await drag(page, { x: x(100), y: y(0) }, { x: x(100), y: y(-20) });
	await apply(window);
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-10);
	expect(Math.abs(change(5000))).toBeLessThan(2);
});
