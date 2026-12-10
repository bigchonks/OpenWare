import { expect, fixtureFile, openTool, test } from "@openware/e2e";

test("imports a file from File > Import > Audio as a track with one clip", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	const area = tool.getByRole("region", { name: "Track area", exact: true });
	const track = area.getByRole("group", { name: "tone", exact: true });
	await expect(track.getByRole("group", { name: "tone, 0.000 to 1.000 s" })).toBeVisible();
	await expect(track.getByRole("button", { name: "tone", exact: true })).toHaveAttribute(
		"aria-pressed",
		"false",
	);
	await expect(tool.getByRole("region", { name: "Timeline, 0.000 to 1.000 s" })).toBeVisible();
	await expect(tool.getByRole("status", { name: "Status", exact: true })).toContainText("Stopped.");
});

test("names an unreadable file in an alert", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("button", { name: "Import audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "notes.txt"));
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
});
