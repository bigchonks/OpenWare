import { expect, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import {
	audioPosition,
	choose,
	clickAt,
	expectSelection,
	expectVisibleRange,
	openWith,
	press,
	type Tool,
	typeTime,
	visibleRange,
} from "./support.ts";

/** Imports gap.wav and zooms in until the Timeline reads 0.000 to 0.750 s. */
async function zoomedGap(page: Page): Promise<Tool> {
	const tool = await openWith(page, "gap.wav");
	for (let i = 0; i < 2; i++) await choose(tool, "View", "Zoom", "Zoom In");
	await expectVisibleRange(tool, 0, 0.75);
	return tool;
}

test("audio.play-view.follow", async ({ page }) => {
	const tool = await zoomedGap(page);
	await press(page, tool, "Space");
	await page.waitForTimeout(1500);
	const [start] = await visibleRange(tool);
	expect(start, "the Timeline's start").toBeGreaterThan(0.5);
});

test("audio.play-view.continuous", async ({ page }) => {
	const tool = await zoomedGap(page);
	await choose(tool, "Transport", "Transport Options", "Continuous scrolling");
	await press(page, tool, "Space");
	await page.waitForTimeout(1000);
	const [position, [start, end]] = [await audioPosition(tool), await visibleRange(tool)];
	expect(
		Math.abs(position - (start + end) / 2),
		`distance of ${position} s from the middle of ${start} to ${end} s`,
	).toBeLessThanOrEqual((end - start) / 10);
});

test("audio.play-view.skip", async ({ page }) => {
	const tool = await zoomedGap(page);
	await clickAt(page, tool, { track: "gap", at: 0.5 });
	await typeTime(tool, "Selection start", 2);
	await typeTime(tool, "Selection end", 2.5);
	await expectSelection(tool, 2, 2.5);
	await expectVisibleRange(tool, 0, 0.75);
	await choose(tool, "View", "Skip to", "Selection Start");
	await expect
		.poll(async () => {
			const [start, end] = await visibleRange(tool);
			return start <= 2 && 2 <= end;
		})
		.toBe(true);
});
