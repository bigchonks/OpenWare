import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	expectNear,
	expectStatus,
	hasColour,
	openWith,
	picture,
	press,
	TOLERANCE,
	type Tool,
	themeColour,
} from "./support.ts";

function meter(tool: Tool): Locator {
	return tool.getByRole("status", { name: "Playback meter", exact: true });
}

/** The levels in dB the Playback meter reads, one per channel. */
async function meterLevels(tool: Tool): Promise<number[]> {
	const text = ((await meter(tool).textContent()) ?? "").replaceAll("−", "-");
	return [...text.matchAll(/(-?\d+(?:\.\d+)?)\s*dB/g)].map((match) => Number(match[1]));
}

/** Whether the Playback Meter toolbar shows the theme's danger colour, as a clip indicator does. */
async function showsClip(page: Page, tool: Tool): Promise<boolean> {
	const toolbar = tool.getByRole("toolbar", { name: "Playback Meter", exact: true });
	return hasColour(await picture(page, toolbar), await themeColour(tool, "danger"));
}

test("audio.meters.level", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await press(page, tool, "Space");
	await page.waitForTimeout(500);
	const levels = await meterLevels(tool);
	expect(levels.length, "levels the meter reads").toBeGreaterThan(0);
	for (const level of levels) expectNear(level, -6, TOLERANCE.aboutLevel, "the meter's peak");
});

test("audio.meters.clip", async ({ page }) => {
	const tool = await openWith(page, "clipped.wav");
	expect(await showsClip(page, tool), "the clip indicator before playing").toBe(false);
	await press(page, tool, "Space");
	await expectStatus(tool, "Playing.");
	await expectStatus(tool, "Stopped.");
	await expect.poll(() => showsClip(page, tool), { message: "the clip indicator" }).toBe(true);
	await meter(tool).click();
	await expect
		.poll(() => showsClip(page, tool), { message: "the clip indicator after the click" })
		.toBe(false);
});
