import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import { decodeAudio, lengthSeconds } from "@openware/e2e/audio";
import { downloadBytes } from "@openware/e2e/documents";
import type { FrameLocator, Page } from "@playwright/test";

// The MP3 and Vorbis encoders are WebAssembly that the tool's content policy lets it load only from
// its own files, so these exports go through the browser as a person makes them.

const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openWithTone(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await item(tool, "Import").click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		item(tool, "Audio").click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	await expect(tool.getByRole("group", { name: "tone", exact: true })).toBeVisible();
	return tool;
}

/** Each lossy format WebAssembly encodes: its name in Format and the format the file decodes as. */
const LOSSY: [label: string, format: string][] = [
	["MP3 Files", "mp3"],
	["Ogg Vorbis Files", "ogg-vorbis"],
];

for (const [label, format] of LOSSY) {
	test(`exports ${label} from the Export Audio dialog`, async ({ page }) => {
		const tool = await openWithTone(page);
		await tool.getByRole("button", { name: "File", exact: true }).click();
		await item(tool, "Export Audio").click();
		const dialog = tool.getByRole("dialog", { name: "Export Audio", exact: true });
		await dialog.getByRole("combobox", { name: "Format", exact: true }).selectOption({ label });
		const [download] = await Promise.all([
			page.waitForEvent("download"),
			dialog.getByRole("button", { name: "Export", exact: true }).click(),
		]);
		const audio = await decodeAudio(await downloadBytes(download));
		expect(audio.format).toBe(format);
		expect(lengthSeconds(audio)).toBeCloseTo(1, 1);
	});
}
