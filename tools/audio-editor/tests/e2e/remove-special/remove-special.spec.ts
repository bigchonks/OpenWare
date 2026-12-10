import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function choose(tool: FrameLocator, menu: string, ...items: string[]) {
	await tool.getByRole("button", { name: menu, exact: true }).click();
	for (const name of items) await tool.getByRole("menuitem", { name, exact: true }).click();
}

async function press(tool: FrameLocator, page: Page, keys: string) {
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press(keys);
}

const expectClips = (tool: FrameLocator, ...names: string[]) =>
	expect
		.poll(() =>
			tool
				.getByRole("group", { name: "tone", exact: true })
				.getByRole("group")
				.evaluateAll((all) => all.map((clip) => clip.getAttribute("aria-label"))),
		)
		.toEqual(names);

test("Remove Special cuts for Paste, trims and leaves gaps, as undo steps", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	const chooser = page.waitForEvent("filechooser");
	await choose(tool, "File", "Import", "Audio");
	await (await chooser).setFiles(fixtureFile("audio-editor", "tone.wav"));
	await press(tool, page, "ControlOrMeta+a");
	await tool.getByRole("textbox", { name: "Selection start", exact: true }).fill("0.5");
	await page.keyboard.press("Enter");
	await choose(tool, "Edit", "Remove Special", "Cut and leave gap");
	await expectClips(tool, "tone, 0.000 to 0.500 s");
	await press(tool, page, "ControlOrMeta+v");
	await expectClips(tool, "tone, 0.000 to 1.000 s");
	await tool.getByRole("button", { name: "Trim audio outside selection" }).click();
	await expectClips(tool, "tone, 0.500 to 1.000 s");
	await press(tool, page, "ControlOrMeta+Alt+k");
	await expectClips(tool);
	await choose(tool, "Edit", "Undo Delete and leave gap");
	await expectClips(tool, "tone, 0.500 to 1.000 s");
	await press(tool, page, "ControlOrMeta+l");
	await choose(tool, "Edit", "Undo Silence Audio");
});
