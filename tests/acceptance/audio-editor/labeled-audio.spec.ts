import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	chooseFilesFromMenu,
	expectNear,
	expectSpans,
	exportAudio,
	menuItem,
	openMenuPath,
	openWith,
	selectAll,
	TOLERANCE,
	type Tool,
} from "./support.ts";

/** Imports tone.wav and labels.txt and selects every track. */
async function withLabels(page: Page): Promise<Tool> {
	const tool = await openWith(page, "tone.wav");
	await chooseFilesFromMenu(page, tool, ["labels.txt"], ["File", "Import", "Labels"]);
	await expectSpans(tool, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	await selectAll(tool);
	return tool;
}

/** Chooses an item of Edit > Labeled Audio; the last match is the submenu's, after the Edit menu's own. */
async function chooseLabeledAudio(tool: Tool, item: string): Promise<void> {
	await openMenuPath(tool, "Edit", "Labeled Audio", item);
	await menuItem(tool, item).last().click();
}

test("audio.labeled-audio.delete", async ({ page }) => {
	const tool = await withLabels(page);
	await chooseLabeledAudio(tool, "Delete");
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.7, TOLERANCE.length, "the length");
});

test("audio.labeled-audio.silence", async ({ page }) => {
	const tool = await withLabels(page);
	await chooseLabeledAudio(tool, "Silence Audio");
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "the length");
	expect(isSilent(audio, { start: 0.5, end: 0.8 }), "0.5 to 0.8 s is silent").toBe(true);
});
