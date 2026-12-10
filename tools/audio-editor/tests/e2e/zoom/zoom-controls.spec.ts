import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function openWithTone(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	await expect(toneTrack(tool)).toHaveCount(1);
	return tool;
}

const toneTrack = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Track area", exact: true })
		.getByRole("group", { name: "tone", exact: true });

const timeline = (tool: FrameLocator) => tool.getByRole("region", { name: /^Timeline, / });

const height = async (tool: FrameLocator) => (await toneTrack(tool).boundingBox())?.height ?? 0;

test("View > Zoom > Zoom In halves the time shown, and the Edit toolbar's Zoom Out doubles it", async ({
	page,
}) => {
	const tool = await openWithTone(page);
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Zoom", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Zoom In", exact: true }).click();
	await expect(timeline(tool)).toHaveAccessibleName("Timeline, 0.000 to 0.500 s");
	const toolbar = tool.getByRole("toolbar", { name: "Edit", exact: true });
	await toolbar.getByRole("button", { name: "Zoom Out", exact: true }).click();
	await expect(timeline(tool)).toHaveAccessibleName("Timeline, 0.000 to 1.000 s");
});

test("Shift and the wheel scrolls the timeline, keeping the time shown", async ({ page }) => {
	const tool = await openWithTone(page);
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press("ControlOrMeta+1");
	await expect(timeline(tool)).toHaveAccessibleName("Timeline, 0.000 to 0.500 s");
	const box = await toneTrack(tool).getByRole("region", { name: "Waveform" }).boundingBox();
	await page.mouse.move((box?.x ?? 0) + 50, (box?.y ?? 0) + 20);
	await page.keyboard.down("Shift");
	await page.mouse.wheel(0, 100);
	await page.keyboard.up("Shift");
	await expect(timeline(tool)).not.toHaveAccessibleName("Timeline, 0.000 to 0.500 s");
	const [start, end] = ((await timeline(tool).getAttribute("aria-label")) ?? "")
		.match(/[\d.]+/g)
		?.map(Number) ?? [0, 0];
	expect(start).toBeGreaterThan(0);
	expect((end ?? 0) - (start ?? 0)).toBeCloseTo(0.5, 3);
});

test("a track's Collapse button shrinks it and, as Expand, gives back its height", async ({
	page,
}) => {
	const tool = await openWithTone(page);
	const full = await height(tool);
	await toneTrack(tool).getByRole("button", { name: "Collapse", exact: true }).click();
	await expect.poll(() => height(tool)).toBeLessThan(full / 2);
	await toneTrack(tool).getByRole("button", { name: "Expand", exact: true }).click();
	await expect.poll(() => height(tool)).toBeCloseTo(full, 0);
});

test("dragging a track's bottom edge resizes it", async ({ page }) => {
	const tool = await openWithTone(page);
	const box = await toneTrack(tool).boundingBox();
	if (box === null) throw new Error("the tone track is not visible");
	const x = box.x + box.width / 2;
	await page.mouse.move(x, box.y + box.height - 2);
	await page.mouse.down();
	await page.mouse.move(x, box.y + box.height + 38, { steps: 5 });
	await page.mouse.up();
	await expect.poll(() => height(tool)).toBeCloseTo(box.height + 40, 0);
});
