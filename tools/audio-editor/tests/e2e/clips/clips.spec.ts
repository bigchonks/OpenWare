import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function openWith(page: Page, file: string): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	const chooser = page.waitForEvent("filechooser");
	await choose(tool, "File", "Import", "Audio");
	await (await chooser).setFiles(fixtureFile("audio-editor", file));
	return tool;
}

async function choose(tool: FrameLocator, menu: string, ...items: string[]) {
	await tool.getByRole("button", { name: menu, exact: true }).click();
	for (const name of items) await tool.getByRole("menuitem", { name, exact: true }).click();
}

async function press(tool: FrameLocator, page: Page, ...keys: string[]) {
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	for (const key of keys) await page.keyboard.press(key);
}

const expectClips = (tool: FrameLocator, track: string, ...names: string[]) =>
	expect
		.poll(() =>
			tool
				.getByRole("group", { name: track, exact: true })
				.getByRole("group")
				.evaluateAll((all) => all.map((clip) => clip.getAttribute("aria-label"))),
		)
		.toEqual(names);

test("Audio Clips splits, joins and renames clips", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await press(tool, page, "ControlOrMeta+a");
	await tool.getByRole("textbox", { name: "Selection start", exact: true }).fill("0.75");
	await page.keyboard.press("Enter");
	await press(tool, page, "ControlOrMeta+i");
	await expectClips(tool, "tone", "tone, 0.000 to 0.750 s", "tone, 0.750 to 1.000 s");
	await press(tool, page, "ControlOrMeta+a", "ControlOrMeta+j");
	await expectClips(tool, "tone", "tone, 0.000 to 1.000 s");
	await tool.getByRole("button", { name: "Clip menu", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Rename Clip", exact: true }).click();
	const name = tool.getByRole("textbox", { name: "Clip name", exact: true });
	await name.fill("Outro");
	await name.press("Escape");
	await expectClips(tool, "tone", "tone, 0.000 to 1.000 s");
	await press(tool, page, "ControlOrMeta+F2");
	await name.fill("Outro");
	await name.press("Enter");
	await expectClips(tool, "tone", "Outro, 0.000 to 1.000 s");
});

test("Detach at Silences leaves clips that a double-click selects and Delete removes", async ({
	page,
}) => {
	const tool = await openWith(page, "gap.wav");
	await press(tool, page, "ControlOrMeta+a");
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await expectClips(tool, "gap", "gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s");
	const box = await tool.getByRole("region", { name: "Waveform", exact: true }).boundingBox();
	await page.mouse.dblclick((box?.x ?? 0) + (box?.width ?? 0) * 0.9, (box?.y ?? 0) + 40);
	await press(tool, page, "ControlOrMeta+k");
	await expectClips(tool, "gap", "gap, 0.000 to 0.500 s");
});
