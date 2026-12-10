import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function importTone(page: Page, tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	await expect(toneTrack(tool)).toHaveCount(1);
}

const toneTrack = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Track area", exact: true })
		.getByRole("group", { name: "tone", exact: true });

/** The names of the tone track's clips, such as "tone, 0.000 to 1.000 s". */
const clips = (tool: FrameLocator) =>
	toneTrack(tool)
		.getByRole("group")
		.evaluateAll((all) => all.map((clip) => clip.getAttribute("aria-label")));

/** Selects 0.25 to 0.75 s of the tone track and deletes it with Ctrl+K. */
async function deleteMiddle(page: Page, tool: FrameLocator): Promise<void> {
	const box = await toneTrack(tool).getByRole("region", { name: "Waveform" }).boundingBox();
	await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) * 0.25, (box?.y ?? 0) + 20);
	for (const [name, seconds] of [
		["Selection start", "0.25"],
		["Selection end", "0.75"],
	] as const) {
		await tool.getByRole("textbox", { name, exact: true }).fill(seconds);
		await tool.getByRole("textbox", { name, exact: true }).press("Enter");
	}
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press("ControlOrMeta+k");
	await expect
		.poll(() => clips(tool))
		.toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
}

test("the Edit toolbar's Undo and Redo undo and redo the last change, and Ctrl+Shift+Z redoes", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	const toolbar = tool.getByRole("toolbar", { name: "Edit", exact: true });
	await expect(toolbar.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
	await importTone(page, tool);
	await deleteMiddle(page, tool);
	await toolbar.getByRole("button", { name: "Undo", exact: true }).click();
	await expect.poll(() => clips(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	await toolbar.getByRole("button", { name: "Redo", exact: true }).click();
	await expect.poll(() => clips(tool)).toHaveLength(2);
	await toolbar.getByRole("button", { name: "Undo", exact: true }).click();
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press("ControlOrMeta+Shift+z");
	await expect.poll(() => clips(tool)).toHaveLength(2);
});

test("History lists every step by what it did, and Up chooses the step before", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	await importTone(page, tool);
	await deleteMiddle(page, tool);
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitem", { name: "History", exact: true }).click();
	const history = tool.getByRole("dialog", { name: "History", exact: true });
	const steps = history.getByRole("listbox", { name: "Manage history" }).getByRole("option");
	await expect(steps).toHaveText([
		"Created new project",
		"Imported tone.wav",
		"Deleted 0.50 seconds at t=0.25",
	]);
	await expect(steps.last()).toHaveAttribute("aria-selected", "true");
	await steps.last().press("ArrowUp");
	await expect(steps.nth(1)).toHaveAttribute("aria-selected", "true");
	await expect(steps.nth(1)).toBeFocused();
	await expect.poll(() => clips(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	await page.keyboard.press("Escape");
	await expect(history).toBeHidden();
});
