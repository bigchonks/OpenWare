import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const thumbnails = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const notes = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Notes", exact: true });
const divider = (tool: FrameLocator, name: string) => tool.getByRole("separator", { name });

/** Opens deck.pptx and makes slide 3 the current one, with the focus in the slide editor. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await thumbnails(tool).getByRole("option", { name: "Numbers" }).click();
	await editor(tool).focus();
}

const widthOf = async (tool: FrameLocator) => (await editor(tool).boundingBox())?.width ?? 0;
const heightOf = async (tool: FrameLocator) =>
	(await notes(tool).locator("..").boundingBox())?.height ?? 0;

test("hides the thumbnail pane and shows it again", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const before = await widthOf(tool);
	await page.keyboard.press("Control+\\");
	await expect(thumbnails(tool)).toBeHidden();
	expect(await widthOf(tool)).toBeGreaterThan(before);
	await tool.getByRole("button", { name: "View", exact: true }).click();
	const item = tool.getByRole("menuitemcheckbox", { name: "Thumbnails", exact: true });
	await expect(item).toHaveAttribute("aria-checked", "false");
	await item.click();
	await expect(
		thumbnails(tool).getByRole("option", { name: "Numbers", selected: true }),
	).toBeVisible();
	expect(await widthOf(tool)).toBe(before);
});

test("moves the focus through the parts of the window", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const stops = [
		notes(tool),
		tool.locator(".status-bar button:visible").first(),
		tool.getByRole("button", { name: "File", exact: true }),
		tool.locator(".slides-frame__toolbars button:enabled:visible").first(),
		thumbnails(tool).getByRole("option", { name: "Numbers" }),
		editor(tool),
	];
	for (const stop of stops) {
		await page.keyboard.press("Control+F6");
		await expect(stop).toBeFocused();
	}
	await page.keyboard.press("Shift+F6");
	await expect(thumbnails(tool).getByRole("option", { name: "Numbers" })).toBeFocused();
	await notes(tool).click();
	await page.keyboard.press("F6");
	await expect(tool.locator(".status-bar button:visible").first()).toBeFocused();
});

test("sizes the panes by their dividers, and resets them", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const [height, width] = [await heightOf(tool), await widthOf(tool)];
	const bar = await divider(tool, "Notes pane height").boundingBox();
	if (bar === null) throw new Error("The divider does not show");
	const [x, y] = [bar.x + bar.width / 2, bar.y + bar.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y - 60, { steps: 4 });
	await page.mouse.up();
	await expect.poll(() => heightOf(tool)).toBe(height + 60);
	await divider(tool, "Thumbnail pane width").focus();
	await page.keyboard.press("ArrowRight");
	await expect.poll(() => widthOf(tool)).toBe(width - 10);
	await tool
		.getByRole("button", { name: "Normal", exact: true })
		.click({ modifiers: ["ControlOrMeta"] });
	await expect.poll(() => heightOf(tool)).toBe(height);
	expect(await widthOf(tool)).toBe(width);
});
