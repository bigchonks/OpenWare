import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

async function openWithTone(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	await expect(tracks(tool)).toHaveCount(1);
	return tool;
}

/** The tracks, each a group named tone after tone.wav. */
const tracks = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Track area", exact: true })
		.getByRole("group", { name: "tone", exact: true });

/** The names of a track's clips, such as "tone, 0.000 to 1.000 s". */
const clips = (track: Locator) =>
	track.getByRole("group").evaluateAll((all) => all.map((clip) => clip.getAttribute("aria-label")));

/** Clicks the tone track's waveform at `seconds`, then types the selection's start and end. */
async function select(page: Page, tool: FrameLocator, start: number, end: number) {
	const waveform = tracks(tool).first().getByRole("region", { name: "Waveform", exact: true });
	const box = await waveform.boundingBox();
	if (box === null) throw new Error("the waveform is not visible");
	await page.mouse.click(box.x + box.width * start, box.y + box.height / 2);
	for (const [name, seconds] of [
		["Selection start", start],
		["Selection end", end],
	] as const) {
		const field = tool.getByRole("textbox", { name, exact: true });
		await field.fill(String(seconds));
		await field.press("Enter");
	}
}

async function press(tool: FrameLocator, page: Page, key: string) {
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press(key);
}

test("the Edit menu shows each command's shortcut and disables it without a selection", async ({
	page,
}) => {
	const tool = await openWithTone(page);
	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	const cut = tool.getByRole("menuitem", { name: "Cut", exact: true });
	await expect(cut).toHaveAttribute("aria-keyshortcuts", "Control+X");
	await expect(cut).toBeDisabled();
	await expect(tool.getByRole("menuitem", { name: "Duplicate", exact: true })).toContainText(
		"Ctrl+D",
	);
});

test("Delete from the menu closes up the time and keeps a clip boundary at the cut", async ({
	page,
}) => {
	const tool = await openWithTone(page);
	await select(page, tool, 0.2, 0.6);
	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Delete", exact: true }).click();
	await expect
		.poll(() => clips(tracks(tool)))
		.toEqual(["tone, 0.000 to 0.200 s", "tone, 0.200 to 0.600 s"]);
	await expect(tool.getByRole("textbox", { name: "Selection end", exact: true })).toHaveValue(
		"00:00:00.200",
	);
});

test("Backspace in the track area deletes, and a copy pasted inside joins the clip", async ({
	page,
}) => {
	const tool = await openWithTone(page);
	await select(page, tool, 0.75, 1);
	await tracks(tool).getByRole("button", { name: "tone", exact: true }).press("Backspace");
	await expect.poll(() => clips(tracks(tool))).toEqual(["tone, 0.000 to 0.750 s"]);
	await select(page, tool, 0, 0.25);
	await press(tool, page, "ControlOrMeta+c");
	await select(page, tool, 0.5, 0.5);
	await press(tool, page, "ControlOrMeta+v");
	await expect.poll(() => clips(tracks(tool))).toEqual(["tone, 0.000 to 1.000 s"]);
	await expect(tool.getByRole("textbox", { name: "Selection end", exact: true })).toHaveValue(
		"00:00:00.750",
	);
});

test("Duplicate puts the selected audio on a new track at the same time", async ({ page }) => {
	const tool = await openWithTone(page);
	await select(page, tool, 0.4, 0.9);
	await press(tool, page, "ControlOrMeta+d");
	await expect(tracks(tool)).toHaveCount(2);
	await expect.poll(() => clips(tracks(tool).nth(1))).toEqual(["tone, 0.400 to 0.900 s"]);
	await expect.poll(() => clips(tracks(tool).first())).toEqual(["tone, 0.000 to 1.000 s"]);
});
