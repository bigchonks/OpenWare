import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const guides = (tool: FrameLocator) => tool.locator("[data-guide]");

/** Opens deck.pptx on its third slide, whose left half is mostly empty. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("listbox", { name: "Slides" }).getByRole("option").nth(2).click();
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 3 of 3");
}

async function chooseInView(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemcheckbox", { name, exact: true }).click();
}

/** Where the middle of a guide's end beside the slide is in the window, where no object covers it. */
async function guideEnd(tool: FrameLocator): Promise<{ x: number; y: number }> {
	const box = await guides(tool).first().boundingBox();
	if (box === null) throw new Error("No guide shows");
	return { x: box.x + box.width / 2, y: box.y + 8 };
}

test("shows the rulers beside the slide editor", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const ruler = tool.getByRole("region", { name: "Horizontal ruler" });
	await expect(ruler).toBeHidden();
	await chooseInView(tool, "Ruler");
	await expect(ruler).toBeVisible();
	await expect(tool.getByRole("region", { name: "Vertical ruler" })).toBeVisible();
	await editor(tool).click({ button: "right", position: { x: 6, y: 6 } });
	await expect(tool.getByRole("menuitemcheckbox", { name: "Ruler" })).toBeChecked();
	await tool.getByRole("menuitemcheckbox", { name: "Ruler" }).click();
	await expect(ruler).toBeHidden();
});

test("drags, copies and deletes the drawing guides", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await page.keyboard.press("Alt+F9");
	await expect(guides(tool)).toHaveCount(2);
	const from = await guideEnd(tool);
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 60, from.y, { steps: 4 });
	await page.mouse.up();
	// Guides lie at eighths of a point, so not at every pixel.
	const moveError = async () => Math.abs((await guideEnd(tool)).x - from.x - 60);
	await expect.poll(moveError).toBeLessThan(2);

	const moved = await guideEnd(tool);
	await page.mouse.move(moved.x, moved.y);
	await page.keyboard.down("Control");
	await page.mouse.down();
	await page.mouse.move(moved.x - 100, moved.y, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.up("Control");
	await expect(guides(tool)).toHaveCount(3);

	await page.mouse.move(moved.x, moved.y);
	await page.mouse.click(moved.x, moved.y, { button: "right" });
	await expect(tool.getByRole("menuitem", { name: "Add Vertical Guide" })).toBeVisible();
	await tool.getByRole("menuitem", { name: "Delete", exact: true }).click();
	await expect(guides(tool)).toHaveCount(2);
});

test("sets the grid in the Grid and Guides dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Grid Settings" }).click();
	const dialog = tool.getByRole("dialog", { name: "Grid and Guides" });
	const spacing = dialog.getByRole("combobox", { name: "Spacing" });
	await expect(spacing).toHaveValue("5 grids per cm");
	await spacing.selectOption("1 cm");
	await dialog.getByRole("spinbutton", { name: "Spacing" }).fill("1.3");
	await expect(spacing).toHaveValue("Custom");
	await dialog.getByRole("checkbox", { name: "Display grid on screen" }).check();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(tool.locator(".grid-lines")).toBeVisible();
	await page.keyboard.press("Shift+F9");
	await expect(tool.locator(".grid-lines")).toBeHidden();
});
