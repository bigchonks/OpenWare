import { expect, fixtureFile, openFromDevice, signIn, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectSpans,
	expectTracks,
	openEditor,
	openMenuPath,
	selectTime,
} from "./support.ts";

/** The names of the project files in the signed-in account's cloud storage. */
async function cloudProjects(page: Page): Promise<string[]> {
	const response = await page.request.get("/api/files");
	expect(response.ok(), "listing the cloud files").toBe(true);
	return ((await response.json()) as { name: string }[])
		.map((file) => file.name)
		.filter((name) => name.endsWith(".audioproj"));
}

test("audio.cloud.round-trip", async ({ page }) => {
	await signIn(page);
	const tool = await openEditor(page);
	const tone = fixtureFile("audio-editor", "tone.wav");
	await openFromDevice(page, await openMenuPath(tool, "File", "Import", "Audio"), tone);
	await expectTracks(tool, ["tone"]);
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await choose(tool, "Edit", "Delete");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);

	await choose(tool, "File", "Save To Cloud");
	await expect.poll(() => cloudProjects(page)).toHaveLength(1);
	const [saved = ""] = await cloudProjects(page);

	const ask = dialog(tool, "Save changes?");
	await choose(tool, "File", "New");
	await expect(ask.or(button(tool, "Import audio"))).toBeVisible();
	if (await ask.isVisible()) await button(ask, "No").click();
	await expectTracks(tool, []);

	await choose(tool, "File", "Open From Cloud");
	const picker = page.getByRole("dialog", { name: "Open from cloud", exact: true });
	await picker.getByRole("button", { name: saved, exact: true }).click();
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
});
