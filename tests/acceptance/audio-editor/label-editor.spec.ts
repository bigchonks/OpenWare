import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	chooseFilesFromMenu,
	dialog,
	expectSpans,
	openWith,
	type Tool,
} from "./support.ts";

async function openWithLabels(page: Page): Promise<Tool> {
	const tool = await openWith(page, "tone.wav");
	await chooseFilesFromMenu(page, tool, ["labels.txt"], ["File", "Import", "Labels"]);
	await expectSpans(tool, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	return tool;
}

async function openLabelEditor(tool: Tool): Promise<Locator> {
	await choose(tool, "Edit", "Labels", "Label Editor");
	const window = dialog(tool, "Label Editor");
	await expect(window).toBeVisible();
	return window;
}

function row(window: Locator, number: number): Locator {
	return window.getByRole("group", { name: `Label ${number}`, exact: true });
}

/** Edits a cell of a Label Editor row: a double-click opens it for typing and Tab keeps the text. */
async function editCell(rowGroup: Locator, name: string, value: string): Promise<void> {
	const cell = rowGroup.getByRole("textbox", { name, exact: true });
	await cell.dblclick();
	await cell.fill(value);
	await cell.press("Tab");
}

test("audio.label-editor.edit", async ({ page }) => {
	const tool = await openWithLabels(page);
	const window = await openLabelEditor(tool);
	await editCell(row(window, 2), "Label", "Chorus");
	await editCell(row(window, 2), "End Time", "0.9");
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await expectSpans(tool, "labels", ["Intro, 0.200 s", "Chorus, 0.500 to 0.900 s"]);
});

test("audio.label-editor.delete", async ({ page }) => {
	const tool = await openWithLabels(page);
	const window = await openLabelEditor(tool);
	await row(window, 1).getByRole("textbox", { name: "Label", exact: true }).click();
	await button(window, "Delete").click();
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await expectSpans(tool, "labels", ["Verse, 0.500 to 0.800 s"]);
});
