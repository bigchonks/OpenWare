import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function importAudio(page: Page, tool: FrameLocator, file: string) {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Audio", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("audio-editor", file));
}

const area = (tool: FrameLocator) => tool.getByRole("region", { name: "Track area", exact: true });
const track = (tool: FrameLocator, name: string) =>
	area(tool).getByRole("group", { name, exact: true });

/** Opens a track's Track menu and chooses `item` from it. */
async function fromTrackMenu(tool: FrameLocator, name: string, item: string) {
	await track(tool, name).getByRole("button", { name: "Track menu", exact: true }).click();
	await tool.getByRole("menuitem", { name: item, exact: true }).click();
}

const expectTracks = (tool: FrameLocator, ...names: string[]) =>
	expect
		.poll(() =>
			area(tool)
				.locator("[data-track-id]")
				.evaluateAll((all) => all.map((group) => group.getAttribute("aria-label"))),
		)
		.toEqual(names);

test("the Tracks menu and the area below the tracks add numbered tracks", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "Tracks", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Add New", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Stereo Track", exact: true }).click();
	await expectTracks(tool, "Audio 1");
	const box = await area(tool).boundingBox();
	if (box === null) throw new Error("the track area is not visible");
	await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20, { button: "right" });
	await tool.getByRole("menuitem", { name: "Add Mono Track", exact: true }).click();
	await expectTracks(tool, "Audio 1", "Audio 2");
	await fromTrackMenu(tool, "Audio 1", "Swap Stereo Channels");
	await expect(track(tool, "Audio 2").getByRole("button", { name: "Audio 2" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});

test("a track is renamed, moved and deleted, and Undo brings it back", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	await importAudio(page, tool, "tone.wav");
	await importAudio(page, tool, "gap.wav");
	await expectTracks(tool, "tone", "gap");
	await fromTrackMenu(tool, "gap", "Rename Track");
	const window = tool.getByRole("dialog", { name: "Set Track Name", exact: true });
	await expect(window.getByRole("textbox", { name: "Track name" })).toHaveValue("gap");
	await window.getByRole("textbox", { name: "Track name" }).fill("Drums");
	await page.keyboard.press("Enter");
	await expectTracks(tool, "tone", "Drums");
	await fromTrackMenu(tool, "Drums", "Move Track Up");
	await expectTracks(tool, "Drums", "tone");
	await track(tool, "Drums").getByRole("button", { name: "Delete track", exact: true }).click();
	await expectTracks(tool, "tone");
	await tool.getByRole("button", { name: "Undo", exact: true }).click();
	await expectTracks(tool, "Drums", "tone");
});
