import { expect, fixtureFile, openTool, test } from "@openware/e2e";

test("Pitch and Speed changes the clip as values are typed, and its title bar buttons show them", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Audio", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("audio-editor", "tone.wav"));
	const clip = tool.getByRole("group", { name: "tone, 0.000 to 1.000 s", exact: true });
	await clip.getByRole("button", { name: "Clip menu", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Pitch and Speed", exact: true }).click();
	const dialog = tool.getByRole("dialog", { name: "Pitch and Speed - tone", exact: true });
	await dialog.getByRole("spinbutton", { name: "Speed (%)", exact: true }).fill("200");
	await expect(tool.getByRole("group", { name: "tone, 0.000 to 0.500 s" })).toBeVisible();
	await dialog.getByRole("spinbutton", { name: "Semitones", exact: true }).press("ArrowUp");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(tool.getByRole("button", { name: "Clip pitch", exact: true })).toHaveAttribute(
		"title",
		"Clip pitch +1",
	);
	await expect(tool.getByRole("button", { name: "Clip speed", exact: true })).toHaveAttribute(
		"title",
		"Clip speed 200%",
	);
	await tool
		.getByRole("button", { name: "Clip pitch", exact: true })
		.click({ modifiers: ["ControlOrMeta"] });
	await expect(tool.getByRole("button", { name: "Clip pitch", exact: true })).toBeHidden();
	const area = await tool.getByRole("region", { name: "Waveform", exact: true }).boundingBox();
	await page.mouse.dblclick((area?.x ?? 0) + (area?.width ?? 0) * 0.1, (area?.y ?? 0) + 40);
	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Audio Clips", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Render Pitch and Speed", exact: true }).click();
	await expect(tool.getByRole("button", { name: "Clip speed", exact: true })).toBeHidden();
	await tool.getByRole("region", { name: "Track area", exact: true }).focus();
	await page.keyboard.press("Alt+ArrowUp");
	await expect(tool.getByRole("button", { name: "Clip pitch", exact: true })).toHaveAttribute(
		"title",
		"Clip pitch +1",
	);
});
