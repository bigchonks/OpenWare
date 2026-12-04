import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	audioPosition,
	button,
	drag,
	expectSelection,
	expectStatus,
	openWith,
	pointAt,
	press,
	selectTime,
	statusBar,
	type Tool,
	visibleRange,
	waveform,
} from "./support.ts";

function enableLooping(tool: Tool): Locator {
	return button(tool.getByRole("toolbar", { name: "Transport", exact: true }), "Enable Looping");
}

/** Drags along the Timeline between the x positions of two times on the gap track. */
async function dragTimeline(page: Page, tool: Tool, from: number, to: number): Promise<void> {
	const box = await tool.getByRole("region", { name: /^Timeline, / }).boundingBox();
	if (box === null) throw new Error("the Timeline is not visible");
	const y = box.y + box.height / 2;
	const start = await pointAt(tool, waveform(tool, "gap"), from);
	const end = await pointAt(tool, waveform(tool, "gap"), to);
	await drag(page, { x: start.x, y }, { x: end.x, y });
}

async function expectPositionWithin(tool: Tool, start: number, end: number, margin = 0) {
	const position = await audioPosition(tool);
	expect(position, "audio position").toBeGreaterThanOrEqual(start - margin);
	expect(position, "audio position").toBeLessThanOrEqual(end + margin);
}

test("audio.looping.selection", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 1, end: 1.5 });
	await press(page, tool, "Shift+L", "Space");
	await page.waitForTimeout(1500);
	await expect(enableLooping(tool)).toHaveAttribute("aria-pressed", "true");
	await expectStatus(tool, "Playing.");
	await expectPositionWithin(tool, 1, 1.5);
});

test("audio.looping.timeline", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	const [from, to] = await visibleRange(tool);
	await dragTimeline(page, tool, 0.5, 1);
	await press(page, tool, "Space");
	await page.waitForTimeout(1000);
	await expect(enableLooping(tool)).toHaveAttribute("aria-pressed", "true");
	await expectStatus(tool, "Playing.");
	await expectPositionWithin(tool, 0.5, 1, (to - from) / 100);
});

test("audio.looping.clear", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 0.5, end: 1 });
	await press(page, tool, "Shift+L", "Home");
	await expect(enableLooping(tool)).toHaveAttribute("aria-pressed", "true");
	await expectSelection(tool, 0, 0);
	await press(page, tool, "Shift+Alt+L", "Space");
	await expect(enableLooping(tool)).not.toHaveAttribute("aria-pressed", "true");
	await expect
		.poll(() => audioPosition(tool), { intervals: [100], timeout: 5_000 })
		.toBeGreaterThan(2.5);
	await expect(statusBar(tool)).toContainText("Stopped.", { timeout: 5_000 });
});
