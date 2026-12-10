import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import { decodeAudio, lengthSeconds } from "@openware/e2e/audio";
import { downloadBytes } from "@openware/e2e/documents";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const menuButton = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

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

async function exportFrom(page: Page, dialog: Locator) {
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		dialog.getByRole("button", { name: "Export", exact: true }).click(),
	]);
	await expect(dialog).toBeHidden();
	const bytes = await downloadBytes(download);
	return { name: download.suggestedFilename(), audio: await decodeAudio(bytes) };
}

const combobox = (dialog: Locator, name: string) =>
	dialog.getByRole("combobox", { name, exact: true });

test("exports FLAC at the default level and bit depth, renaming the file", async ({ page }) => {
	const dialog = await openExport(await openWithTone(page));
	await combobox(dialog, "Format").selectOption({ label: "FLAC Files" });
	await expect(dialog.getByRole("textbox", { name: "File name" })).toHaveValue("tone.flac");
	await expect(combobox(dialog, "Level")).toHaveValue("5");
	await expect(combobox(dialog, "Bit Depth")).toHaveValue("16");
	const { name, audio } = await exportFrom(page, dialog);
	expect([name, audio.format, audio.sampleRate]).toEqual(["tone.flac", "flac", 44100]);
	expect(lengthSeconds(audio)).toBeCloseTo(1, 3);
});

test("exports AIFF from Other uncompressed files with its header and encoding", async ({
	page,
}) => {
	const dialog = await openExport(await openWithTone(page));
	await combobox(dialog, "Format").selectOption({ label: "Other uncompressed files" });
	await combobox(dialog, "Header").selectOption({ label: "AIFF (Apple/SGI)" });
	await combobox(dialog, "Encoding").selectOption({ label: "Signed 24-bit PCM" });
	const { name, audio } = await exportFrom(page, dialog);
	expect([name, audio.format, audio.encoding]).toEqual(["tone.aiff", "aiff", "pcm24"]);
	expect(lengthSeconds(audio)).toBeCloseTo(1, 3);
});

test("shows each lossy format's options and exports Opus at 48 kHz", async ({ page }) => {
	const dialog = await openExport(await openWithTone(page));
	await combobox(dialog, "Format").selectOption({ label: "MP3 Files" });
	await expect(combobox(dialog, "Bit Rate Mode")).toHaveValue("preset");
	await expect(combobox(dialog, "Quality")).toHaveValue("standard");
	await combobox(dialog, "Bit Rate Mode").selectOption({ label: "Constant" });
	await expect(combobox(dialog, "Quality")).toHaveValue("128");
	await combobox(dialog, "Format").selectOption({ label: "Ogg Vorbis Files" });
	await expect(dialog.getByRole("slider", { name: "Quality", exact: true })).toHaveValue("5");
	await combobox(dialog, "Format").selectOption({ label: "Opus Files" });
	await expect(combobox(dialog, "Bit Rate")).toHaveValue("128");
	const { name, audio } = await exportFrom(page, dialog);
	expect([name, audio.format, audio.sampleRate]).toEqual(["tone.opus", "ogg-opus", 48000]);
	expect(lengthSeconds(audio)).toBeCloseTo(1, 2);
});
