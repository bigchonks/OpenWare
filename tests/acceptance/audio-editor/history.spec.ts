import { expect, test } from "@openware/e2e";
import { lengthSeconds, sameSamples } from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectNear,
	expectSpans,
	exportAudio,
	fixtureAudio,
	menuItem,
	openWith,
	press,
	selectTime,
	TOLERANCE,
	type Tool,
} from "./support.ts";

/** Selects a time range on the tone track and deletes it with Ctrl+K. */
async function deleteTime(page: Page, tool: Tool, start: number, end: number): Promise<void> {
	await selectTime(page, tool, { track: "tone", start, end });
	await press(page, tool, "ControlOrMeta+k");
}

/** The items of the open menu, in order. */
function openMenuItems(tool: Tool): Locator {
	return tool.getByRole("menu").getByRole("menuitem");
}

test("audio.history.undo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await deleteTime(page, tool, 0.25, 0.75);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await press(page, tool, "ControlOrMeta+z");
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(1);
	expect(
		sameSamples(audio.channels[0] ?? new Float32Array(), tone.channels[0] ?? new Float32Array()),
		"the export matches tone.wav sample for sample",
	).toBe(true);
});

test("audio.history.redo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await deleteTime(page, tool, 0.25, 0.75);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await press(page, tool, "ControlOrMeta+z");
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	await press(page, tool, "ControlOrMeta+y");
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.5, TOLERANCE.length, "length");
});

test("audio.history.names", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await deleteTime(page, tool, 0.25, 0.75);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await button(tool, "Edit").click();
	await expect(openMenuItems(tool).first()).toHaveAccessibleName("Undo Delete");
	await menuItem(tool, "Undo Delete").click();
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	await button(tool, "Edit").click();
	await expect(openMenuItems(tool).nth(1)).toHaveAccessibleName("Redo Delete");
});

test("audio.history.jump", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await deleteTime(page, tool, 0, 0.1);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.900 s"]);
	await deleteTime(page, tool, 0, 0.1);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.800 s"]);
	await choose(tool, "View", "History");
	const steps = dialog(tool, "History")
		.getByRole("listbox", { name: "Manage history", exact: true })
		.getByRole("option");
	// Created new project, the import, and the two deletions.
	await expect(steps).toHaveCount(4);
	await steps.nth(1).click();
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	await steps.last().click();
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.800 s"]);
});
