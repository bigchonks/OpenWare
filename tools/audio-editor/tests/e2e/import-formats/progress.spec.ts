import { expect, fixtureFile, openTool, test } from "@openware/e2e";

// Decoding a long file runs in slices, so the window keeps answering: a progress dialog shows how
// far it is, and its Cancel imports nothing.

/** Five minutes of MP3: the one-second tone.mp3 three hundred times over. */
function longMp3(): Buffer {
	const tone = fixtureFile("audio-editor", "tone.mp3").buffer;
	return Buffer.concat(Array.from({ length: 300 }, () => tone));
}

test("a long import shows its progress, and Cancel leaves the project empty", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles({ name: "long.mp3", mimeType: "audio/mpeg", buffer: longMp3() });

	const dialog = tool.getByRole("dialog", { name: "Import", exact: true });
	await expect(dialog.getByRole("progressbar", { name: "Importing long.mp3" })).toBeVisible();
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

	await expect(dialog).toBeHidden();
	await expect(tool.getByRole("button", { name: "Import audio", exact: true })).toBeVisible();
	await expect(tool.getByRole("group", { name: "long", exact: true })).toHaveCount(0);
	await expect(tool.getByRole("alert")).toHaveCount(0);
});
