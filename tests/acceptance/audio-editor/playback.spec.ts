import { expect, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import {
	audioPosition,
	expectSelection,
	expectStatus,
	focusTool,
	openWith,
	press,
	readSelection,
	selectionField,
	selectTime,
	setCursor,
	statusBar,
	type Tool,
} from "./support.ts";

/** Reads the audio position for as long as the status bar reads Playing., up to `limit` seconds. */
async function positionsWhilePlaying(tool: Tool, limit: number): Promise<number[]> {
	const started = Date.now();
	const positions: number[] = [];
	while (Date.now() - started < limit * 1000) {
		const position = await audioPosition(tool);
		if (!((await statusBar(tool).textContent()) ?? "").includes("Playing.")) break;
		positions.push(position);
	}
	return positions;
}

/** Presses Space with the focus in the tool and returns when it was pressed, in milliseconds. */
async function pressSpace(page: Page, tool: Tool): Promise<number> {
	await focusTool(tool);
	const pressed = Date.now();
	await page.keyboard.press("Space");
	return pressed;
}

test("audio.playback.play", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const pressed = await pressSpace(page, tool);
	await expectStatus(tool, "Playing.");
	const positions = await positionsWhilePlaying(tool, 1.5);
	await expectStatus(tool, "Stopped.");
	const seconds = (Date.now() - pressed) / 1000;
	expect(positions.at(-1) ?? 0, "the audio position advances").toBeGreaterThan(positions[0] ?? 0);
	expect(Math.max(...positions), "playback reaches the project's end").toBeGreaterThan(0.9);
	expect(seconds, "seconds from Space until Stopped.").toBeLessThanOrEqual(1.5);
});

test("audio.playback.selection", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 1, end: 1.5 });
	const pressed = await pressSpace(page, tool);
	await expectStatus(tool, "Playing.");
	const positions = await positionsWhilePlaying(tool, 2);
	await expectStatus(tool, "Stopped.");
	const seconds = (Date.now() - pressed) / 1000;
	for (const position of positions) {
		expect(position, "audio position while playing").toBeGreaterThanOrEqual(0.999);
		expect(position, "audio position while playing").toBeLessThanOrEqual(1.501);
	}
	expect(Math.max(...positions), "playback reaches the selection's end").toBeGreaterThan(1.4);
	expect(seconds, "seconds from Space until Stopped.").toBeGreaterThanOrEqual(0.45);
	expect(seconds, "seconds from Space until Stopped.").toBeLessThanOrEqual(1);
});

test("audio.playback.set-cursor", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await press(page, tool, "Space");
	await expectStatus(tool, "Playing.");
	await page.waitForTimeout(1000);
	await press(page, tool, "x");
	await expectStatus(tool, "Stopped.");
	const [start] = await readSelection(tool);
	expect(start).toBeGreaterThanOrEqual(0.8);
	expect(start).toBeLessThanOrEqual(1.5);
});

test("audio.playback.pause", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await press(page, tool, "Space");
	await expectStatus(tool, "Playing.");
	await press(page, tool, "p");
	await expectStatus(tool, "Paused.");
	const paused = await audioPosition(tool);
	await page.waitForTimeout(1000);
	await expectStatus(tool, "Paused.");
	expect(await audioPosition(tool), "audio position while paused").toBeCloseTo(paused, 3);
	await press(page, tool, "p");
	await expectStatus(tool, "Playing.");
	const resumed = await audioPosition(tool);
	expect(resumed, "audio position on resuming").toBeGreaterThanOrEqual(paused - 0.0005);
	expect(resumed, "audio position on resuming").toBeLessThan(paused + 0.5);
	await expect.poll(() => audioPosition(tool)).toBeGreaterThan(resumed);
});

test("audio.playback.ends", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setCursor(page, tool, { track: "gap", at: 1 });
	await press(page, tool, "End");
	await expectSelection(tool, 3, 3);
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:03.000");
	await press(page, tool, "Shift+Home");
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:00.000");
	await expect(selectionField(tool, "Selection end")).toHaveValue("00:00:03.000");
});
