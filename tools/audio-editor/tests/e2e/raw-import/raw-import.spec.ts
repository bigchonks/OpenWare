import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

/** Chooses tone.raw from File > Import > Raw Data, which opens the Import Raw Data dialog. */
async function chooseRaw(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Raw Data", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.raw"));
	return tool;
}

test("guesses tone.raw's format and imports it as a track named tone", async ({ page }) => {
	const tool = await chooseRaw(page);
	const dialog = tool.getByRole("dialog", { name: "Import Raw Data", exact: true });
	const choice = (name: string) => dialog.getByRole("combobox", { name, exact: true });
	await expect(choice("Encoding").locator("option:checked")).toHaveText("Signed 16-bit PCM");
	await expect(choice("Byte order").locator("option:checked")).toHaveText("Little-endian");
	await expect(choice("Channels").locator("option:checked")).toHaveText("1 Channel (Mono)");
	await dialog.getByRole("spinbutton", { name: "Sample rate (Hz)", exact: true }).fill("44100");
	await dialog.getByRole("button", { name: "Import", exact: true }).click();
	await expect(dialog).toBeHidden();
	const track = tool.getByRole("group", { name: "tone", exact: true });
	await expect(track.getByRole("group", { name: "tone, 0.000 to 1.000 s" })).toBeVisible();
});

test("a sample rate of half imports the data twice as long", async ({ page }) => {
	const tool = await chooseRaw(page);
	const dialog = tool.getByRole("dialog", { name: "Import Raw Data", exact: true });
	await dialog.getByRole("spinbutton", { name: "Sample rate (Hz)", exact: true }).fill("22050");
	await dialog.getByRole("button", { name: "Import", exact: true }).click();
	const track = tool.getByRole("group", { name: "tone", exact: true });
	await expect(track.getByRole("group", { name: "tone, 0.000 to 2.000 s" })).toBeVisible();
});

test("Cancel imports nothing", async ({ page }) => {
	const tool = await chooseRaw(page);
	const dialog = tool.getByRole("dialog", { name: "Import Raw Data", exact: true });
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(tool.getByRole("group", { name: "tone", exact: true })).toHaveCount(0);
});
