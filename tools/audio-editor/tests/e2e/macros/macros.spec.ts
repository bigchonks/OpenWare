import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import { decodeAudio, sameSamples } from "@openware/e2e/audio";
import { downloadBytes, zipEntries } from "@openware/e2e/documents";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const menuButton = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const button = (scope: Locator, name: string) => scope.getByRole("button", { name, exact: true });
const dialogNamed = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });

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

async function openManager(tool: FrameLocator): Promise<Locator> {
	await menuButton(tool, "Tools").click();
	await item(tool, "Macro Manager").click();
	const manager = dialogNamed(tool, "Macro Manager");
	await expect(manager).toBeVisible();
	return manager;
}

async function exportedSamples(page: Page, tool: FrameLocator): Promise<Float32Array> {
	await menuButton(tool, "File").click();
	await item(tool, "Export Audio").click();
	const dialog = dialogNamed(tool, "Export Audio");
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		button(dialog, "Export").click(),
	]);
	const audio = await decodeAudio(await downloadBytes(download));
	return audio.channels[0] ?? new Float32Array();
}

test("a macro made in the Macro Manager runs from Tools > Apply Macro", async ({ page }) => {
	const tool = await openWithTone(page);
	const before = await exportedSamples(page, tool);
	const manager = await openManager(tool);
	await expect(manager.getByRole("listbox", { name: "Macros" }).getByRole("option")).toHaveText([
		"Fade Ends",
		"MP3 Conversion",
	]);
	await button(manager, "New").click();
	const naming = dialogNamed(tool, "New Macro");
	await naming.getByRole("textbox", { name: "Macro name" }).fill("Flip");
	await button(naming, "OK").click();
	await button(manager, "Insert").click();
	const select = dialogNamed(tool, "Select Command");
	await select.getByRole("option", { name: "Invert (effect.invert)" }).click();
	await button(select, "OK").click();
	const steps = manager.getByRole("listbox", { name: "Steps" });
	await expect(steps.getByRole("option")).toHaveText(["01 Invert"]);
	await button(manager, "Save").click();
	await button(manager, "Close").click();
	await expect(manager).toBeHidden();
	await menuButton(tool, "Tools").click();
	await item(tool, "Apply Macro").click();
	await item(tool, "Flip").click();
	const flipped = await exportedSamples(page, tool);
	expect(
		sameSamples(
			flipped,
			before.map((sample) => -sample),
		),
	).toBe(true);
	await menuButton(tool, "Tools").click();
	await item(tool, "Apply Macro").click();
	await item(tool, "Palette").click();
	const palette = dialogNamed(tool, "Macros Palette");
	await expect(palette.getByRole("listbox", { name: "Macros" }).getByRole("option")).toHaveText([
		"Fade Ends",
		"MP3 Conversion",
		"Flip",
	]);
	await expect(palette.getByRole("listbox", { name: "Steps" })).toHaveCount(0);
	await button(palette, "Close").click();
	await expect(palette).toBeHidden();
});

test("Files runs the chosen macro on each file and saves one ZIP", async ({ page }) => {
	const tool = await openWithTone(page);
	const manager = await openManager(tool);
	const [unexported] = await Promise.all([
		page.waitForEvent("filechooser"),
		button(manager, "Files").click(),
	]);
	await unexported.setFiles(fixtureFile("audio-editor", "tone.wav"));
	const message = dialogNamed(tool, "Apply Macro to Files");
	await expect(message).toContainText("Fade Ends exported no files.");
	await button(message, "OK").click();
	await manager.getByRole("option", { name: "MP3 Conversion" }).click();
	await expect(manager.getByRole("listbox", { name: "Steps" }).getByRole("option")).toHaveText([
		"01 Normalize removeDcOffset=true peakAmplitude=-1",
		'02 Export Audio format="mp3"',
	]);
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		button(manager, "Files").click(),
	]);
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		chooser.setFiles([
			fixtureFile("audio-editor", "tone.wav"),
			fixtureFile("audio-editor", "gap.wav"),
		]),
	]);
	const names = zipEntries(await downloadBytes(download)).map((entry) => entry.name);
	expect(names.sort()).toEqual(["gap.mp3", "tone.mp3"]);
	await expect(tool.getByRole("group", { name: "tone", exact: true })).toBeVisible();
	await expect(tool.getByRole("group", { name: "gap", exact: true })).toHaveCount(0);
});

test("Edit Parameters sets a step's parameters in the command's own dialog", async ({ page }) => {
	const tool = await openWithTone(page);
	const manager = await openManager(tool);
	await manager.getByRole("option", { name: "MP3 Conversion" }).click();
	const steps = manager.getByRole("listbox", { name: "Steps" });
	await steps.getByRole("option").first().click();
	await button(manager, "Edit").click();
	const select = dialogNamed(tool, "Select Command");
	const parameters = select.getByRole("textbox", { name: "Parameters" });
	await expect(parameters).toHaveValue("removeDcOffset=true peakAmplitude=-1");
	await button(select, "Edit Parameters").click();
	const normalize = dialogNamed(tool, "Normalize");
	await normalize.getByRole("spinbutton", { name: "Peak amplitude (dB)" }).fill("-3");
	await button(normalize, "Apply").click();
	await expect(normalize).toBeHidden();
	await expect(parameters).toHaveValue(/peakAmplitude=-3/);
	await button(select, "OK").click();
	await expect(steps.getByRole("option").first()).toContainText("peakAmplitude=-3");
});
