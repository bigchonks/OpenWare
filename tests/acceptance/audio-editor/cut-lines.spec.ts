import { expect, test } from "@openware/e2e";
import { lengthSeconds, sameSamples } from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectNear,
	exportAudio,
	fixtureAudio,
	openWith,
	selectTime,
	setControl,
	spans,
	TOLERANCE,
	type Tool,
	track,
} from "./support.ts";

/** Imports tone.wav, checks Enable cut lines on the Tracks Behaviors page and selects 0.25 to 0.75 s. */
async function openWithCutLines(page: Page): Promise<Tool> {
	const tool = await openWith(page, "tone.wav");
	await choose(tool, "Edit", "Preferences");
	const window = dialog(tool, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages", exact: true })
		.getByRole("tab", { name: "Tracks Behaviors", exact: true })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Tracks Behaviors", exact: true });
	await setControl(panel, "Enable cut lines", true);
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	return tool;
}

function cutLine(tool: Tool): Locator {
	return button(track(tool, "tone"), "Cut line at 0.250 s");
}

async function trackEnd(tool: Tool): Promise<number> {
	return Math.max(0, ...(await spans(tool, "tone")).map((span) => span.end));
}

test("audio.cut-lines.restore", async ({ page }) => {
	const tool = await openWithCutLines(page);
	await choose(tool, "Edit", "Cut");
	await expect(cutLine(tool)).toBeVisible();
	await expect.poll(() => trackEnd(tool)).toBe(0.5);
	await cutLine(tool).click();
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(tone.channels.length);
	expect(sameSamples(audio.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
		true,
	);
});

test("audio.cut-lines.remove", async ({ page }) => {
	const tool = await openWithCutLines(page);
	await choose(tool, "Edit", "Cut");
	await expect(cutLine(tool)).toBeVisible();
	await cutLine(tool).click({ button: "right" });
	await expect(cutLine(tool)).toHaveCount(0);
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.5, TOLERANCE.length, "length");
});
