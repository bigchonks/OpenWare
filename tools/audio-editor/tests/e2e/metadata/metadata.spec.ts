import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import { flacComments, wavInfoTags } from "@openware/e2e/audio";
import { downloadBytes } from "@openware/e2e/documents";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const menuButton = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const textbox = (dialog: Locator, name: string) =>
	dialog.getByRole("textbox", { name, exact: true });
const button = (dialog: Locator, name: string) => dialog.getByRole("button", { name, exact: true });

async function openWithTone(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await menuButton(tool, "File").click();
	await item(tool, "Import").click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		item(tool, "Audio").click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	await expect(tool.getByRole("group", { name: "tone", exact: true })).toBeVisible();
	return tool;
}

async function openExport(tool: FrameLocator): Promise<Locator> {
	await menuButton(tool, "File").click();
	await item(tool, "Export Audio").click();
	const dialog = tool.getByRole("dialog", { name: "Export Audio", exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

async function exportBytes(page: Page, dialog: Locator): Promise<Uint8Array> {
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		button(dialog, "Export").click(),
	]);
	await expect(dialog).toBeHidden();
	return downloadBytes(download);
}

const metadataDialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Edit Metadata Tags", exact: true });

test("tags set in the Metadata Editor go into the exported WAV file", async ({ page }) => {
	const tool = await openWithTone(page);
	await menuButton(tool, "Edit").click();
	await item(tool, "Metadata Editor").click();
	const dialog = metadataDialog(tool);
	await expect(dialog).toBeVisible();
	await textbox(dialog, "Artist Name").fill("Suite Fixtures");
	await textbox(dialog, "Track Title").fill("Tone");
	await button(dialog, "OK").click();
	await expect(dialog).toBeHidden();
	const tags = wavInfoTags(await exportBytes(page, await openExport(tool)));
	expect([tags.IART, tags.INAM]).toEqual(["Suite Fixtures", "Tone"]);
});

test("Edit Metadata in Export Audio adds a tag, and Cancel drops changes", async ({ page }) => {
	const tool = await openWithTone(page);
	const exporting = await openExport(tool);
	await exporting.getByRole("combobox", { name: "Format" }).selectOption({ label: "FLAC Files" });
	await button(exporting, "Edit Metadata").click();
	const dialog = metadataDialog(tool);
	await button(dialog, "Add").click();
	await expect(textbox(dialog, "Tag")).toBeFocused();
	await textbox(dialog, "Tag").fill("Mood");
	await textbox(dialog, "Value").fill("calm");
	await textbox(dialog, "Genre").fill("Test");
	await button(dialog, "OK").click();
	await button(exporting, "Edit Metadata").click();
	await textbox(dialog, "Genre").fill("Changed");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	const comments = flacComments(await exportBytes(page, exporting));
	expect([comments.GENRE, comments.MOOD]).toEqual(["Test", "calm"]);
});
