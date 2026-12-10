import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import { downloadBytes } from "@openware/e2e/documents";
import type { FileChooser, FrameLocator, Locator, Page } from "@playwright/test";

const button = (scope: FrameLocator | Locator, name: string) =>
	scope.getByRole("button", { name, exact: true });

async function choose(tool: FrameLocator, menu: string, ...items: string[]) {
	await button(tool, menu).click();
	for (const name of items) await tool.getByRole("menuitem", { name, exact: true }).click();
}

/** Answers the file chooser that `opening` opens with one file. */
async function chooseFile(
	page: Page,
	opening: Promise<void>,
	file: Parameters<FileChooser["setFiles"]>[0],
) {
	const [chooser] = await Promise.all([page.waitForEvent("filechooser"), opening]);
	await chooser.setFiles(file);
}

/** Runs `saving` and returns the name and bytes of the file it downloads. */
async function saved(page: Page, saving: Promise<void>) {
	const [download] = await Promise.all([page.waitForEvent("download"), saving]);
	return {
		name: download.suggestedFilename(),
		mimeType: "application/octet-stream",
		buffer: Buffer.from(await downloadBytes(download)),
	};
}

const tone = (tool: FrameLocator) => tool.getByRole("group", { name: "tone", exact: true });
const ask = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Save changes?", exact: true });

test("New asks about unsaved changes, and a saved project opens again as it was", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	await chooseFile(
		page,
		choose(tool, "File", "Import", "Audio"),
		fixtureFile("audio-editor", "tone.wav"),
	);
	await expect(tone(tool)).toBeVisible();

	await choose(tool, "File", "New");
	await expect(ask(tool)).toContainText("Save changes to tone?");
	await page.keyboard.press("Escape");
	await expect(ask(tool)).toBeHidden();
	await expect(tone(tool)).toBeVisible();

	const file = await saved(page, choose(tool, "File", "Save Project"));
	expect(file.name).toBe("tone.audioproj");
	await choose(tool, "File", "New");
	await expect(tone(tool)).toHaveCount(0);
	await expect(ask(tool)).toBeHidden();

	await chooseFile(page, choose(tool, "File", "Open"), file);
	await expect(tone(tool).getByRole("group", { name: "tone, 0.000 to 1.000 s" })).toBeVisible();
	await choose(tool, "File", "Close Project");
	await expect(tone(tool)).toHaveCount(0);
});

test("Yes saves before closing, and Save Project As asks for the project's name", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	await chooseFile(page, choose(tool, "File", "Open"), fixtureFile("audio-editor", "tone.wav"));
	await expect(tone(tool)).toBeVisible();

	const named = tool.getByRole("dialog", { name: "Save Project As", exact: true });
	await choose(tool, "File", "Save Project As");
	await named.getByRole("textbox", { name: "Project name", exact: true }).fill("Mix");
	const file = await saved(page, button(named, "OK").click());
	expect(file.name).toBe("Mix.audioproj");

	await chooseFile(
		page,
		choose(tool, "File", "Import", "Audio"),
		fixtureFile("audio-editor", "gap.wav"),
	);
	await choose(tool, "File", "Close Project");
	await expect(ask(tool)).toContainText("Save changes to Mix?");
	const closing = await saved(page, button(ask(tool), "Yes").click());
	expect(closing.name).toBe("Mix.audioproj");
	await expect(tone(tool)).toHaveCount(0);
	await expect(button(tool, "Import audio")).toBeVisible();
});
