import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

// Every format File > Import > Audio reads is decoded by the tool itself, the same in the browser
// as in its session, so each file becomes a track named after it with one clip of its length.

async function importFile(page: Page, name: string): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", name));
	return tool;
}

for (const name of ["tone.flac", "tone.aiff"]) {
	test(`imports ${name} as a track whose clip spans the whole second`, async ({ page }) => {
		const tool = await importFile(page, name);
		const track = tool.getByRole("group", { name: "tone", exact: true });
		await expect(track.getByRole("group", { name: "tone, 0.000 to 1.000 s" })).toBeVisible();
	});
}

for (const name of ["tone.mp3", "tone.ogg", "tone.opus"]) {
	test(`imports ${name}, a lossy file, as a track named tone`, async ({ page }) => {
		const tool = await importFile(page, name);
		const track = tool.getByRole("group", { name: "tone", exact: true });
		await expect(
			track.getByRole("group", { name: /^tone, 0\.000 to (0\.99\d|1\.00\d) s$/ }),
		).toBeVisible();
		await expect(tool.getByRole("alert")).toHaveCount(0);
	});
}
