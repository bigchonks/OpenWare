import { expect, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectSpans,
	expectTracks,
	openEditor,
	openWith,
	selectTime,
	type Tool,
} from "./support.ts";

/** Loads the tool's page again, as a reload does, and returns its new frame. */
const reload = (page: Page): Promise<Tool> => openEditor(page);

test("audio.recovery.recover", async ({ page }) => {
	const before = await openWith(page, "tone.wav");
	await selectTime(page, before, { track: "tone", start: 0.25, end: 0.75 });
	await choose(before, "Edit", "Delete");
	await expectSpans(before, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	const tool = await reload(page);
	const recover = dialog(tool, "Recover projects");
	await button(recover, "Recover").click();
	await expect(recover).toBeHidden();
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
});

test("audio.recovery.discard", async ({ page }) => {
	await openWith(page, "tone.wav");
	const first = await reload(page);
	const recover = dialog(first, "Recover projects");
	await button(recover, "Discard").click();
	await expect(recover).toBeHidden();
	const tool = await reload(page);
	await expect(button(tool, "Import audio")).toBeVisible();
	await expectTracks(tool, []);
	await expect(dialog(tool, "Recover projects")).toHaveCount(0);
});
