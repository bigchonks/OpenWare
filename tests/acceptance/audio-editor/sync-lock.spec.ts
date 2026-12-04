import { expect, test } from "@openware/e2e";
import { lengthSeconds } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	choose,
	expectNear,
	expectSelection,
	expectSpans,
	exportAudio,
	openWith,
	press,
	selectTime,
	setCursor,
	spans,
	TOLERANCE,
	type Tool,
	trackButton,
} from "./support.ts";

async function syncLockOn(tool: Tool): Promise<void> {
	await choose(tool, "Tracks", "Keep tracks synchronized (Sync-Lock)");
}

/** Adds a point label with Ctrl+B at a time on a track, typing its text. */
async function addPointLabel(
	page: Page,
	tool: Tool,
	label: { track: string; at: number; text: string },
): Promise<void> {
	await setCursor(page, tool, { track: label.track, at: label.at });
	await press(page, tool, "ControlOrMeta+B");
	await expect(tool.getByRole("textbox", { name: "Label text", exact: true })).toBeFocused();
	await page.keyboard.type(label.text);
	await page.keyboard.press("Enter");
}

/** The end of the last clip on the `index`th tone track. */
async function trackEnd(tool: Tool, index: number): Promise<number> {
	return Math.max(...(await spans(tool, "tone", index)).map(({ end }) => end));
}

test("audio.sync-lock.labels", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await addPointLabel(page, tool, { track: "tone", at: 0.8, text: "L1" });
	await expectSpans(tool, "Labels 1", ["L1, 0.800 s"]);
	await syncLockOn(tool);
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await press(page, tool, "ControlOrMeta+X");
	await expectSpans(tool, "Labels 1", ["L1, 0.600 s"]);
});

test("audio.sync-lock.audio", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await syncLockOn(tool);
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await press(page, tool, "ControlOrMeta+K");
	for (const index of [0, 1]) {
		await expect
			.poll(() => trackEnd(tool, index), { message: `the end of tone track ${index + 1}` })
			.toBeCloseTo(0.8, 3);
	}
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.8, TOLERANCE.length, "the length");
});

test("audio.sync-lock.select", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await syncLockOn(tool);
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await press(page, tool, "ControlOrMeta+Shift+Y");
	for (const index of [0, 1]) {
		await expect(trackButton(tool, "tone", "tone", index)).toHaveAttribute("aria-pressed", "true");
	}
	await expectSelection(tool, 0.2, 0.4);
});
