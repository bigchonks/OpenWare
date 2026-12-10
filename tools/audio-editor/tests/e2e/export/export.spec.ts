import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import { decodeAudio, lengthSeconds, peakDb } from "@openware/e2e/audio";
import { downloadBytes } from "@openware/e2e/documents";
import type { FrameLocator, Locator, Page } from "@playwright/test";

async function openWith(page: Page, name?: string): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	if (name === undefined) return tool;
	await menuButton(tool, "File").click();
	await item(tool, "Import").click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		item(tool, "Audio").click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", name));
	await expect(
		tool.getByRole("group", { name: name.replace(".wav", ""), exact: true }),
	).toBeVisible();
	return tool;
}

const menuButton = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openExport(tool: FrameLocator): Promise<Locator> {
	await menuButton(tool, "File").click();
	await item(tool, "Export Audio").click();
	const dialog = tool.getByRole("dialog", { name: "Export Audio", exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

async function exportFrom(page: Page, dialog: Locator) {
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		dialog.getByRole("button", { name: "Export", exact: true }).click(),
	]);
	await expect(dialog).toBeHidden();
	const bytes = await downloadBytes(download);
	return { name: download.suggestedFilename(), audio: await decodeAudio(bytes) };
}

test("Export Audio is disabled until the project has a track", async ({ page }) => {
	const tool = await openWith(page);
	await menuButton(tool, "File").click();
	await expect(item(tool, "Export Audio")).toBeDisabled();
});

test("exports the project as a mono 16-bit WAV named after its track", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const dialog = await openExport(tool);
	await expect(dialog.getByRole("textbox", { name: "File name" })).toHaveValue("tone.wav");
	await expect(dialog.getByRole("radio", { name: "Mono" })).toBeChecked();
	await expect(dialog.getByRole("radio", { name: "Entire project" })).toBeChecked();
	const { name, audio } = await exportFrom(page, dialog);
	expect(name).toBe("tone.wav");
	expect([audio.encoding, audio.sampleRate, audio.channels.length]).toEqual(["pcm16", 44100, 1]);
	expect(lengthSeconds(audio)).toBeCloseTo(1, 3);
	expect(peakDb(audio)).toBeCloseTo(-6.02, 1);
});

test("exports the selected time in stereo at another rate and encoding", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press("ControlOrMeta+a");
	const start = tool.getByRole("textbox", { name: "Selection start", exact: true });
	await start.fill("2.5");
	await start.press("Enter");
	const dialog = await openExport(tool);
	await dialog.getByRole("textbox", { name: "File name" }).fill("ending");
	await dialog.getByRole("radio", { name: "Stereo" }).check();
	await dialog.getByRole("combobox", { name: "Sample rate" }).selectOption({ label: "22050 Hz" });
	await dialog.getByRole("combobox", { name: "Encoding" }).selectOption({ label: "32-bit float" });
	await dialog.getByRole("radio", { name: "Current selection" }).check();
	const { name, audio } = await exportFrom(page, dialog);
	expect(name).toBe("ending.wav");
	expect([audio.encoding, audio.sampleRate, audio.channels.length]).toEqual(["float32", 22050, 2]);
	expect(lengthSeconds(audio)).toBeCloseTo(0.5, 3);
	expect(peakDb(audio, "whole", 1)).toBeCloseTo(-6.02, 1);
});
