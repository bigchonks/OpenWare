import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const rotation = (tool: FrameLocator) => tool.getByRole("spinbutton", { name: "Rotation" });

/** Opens deck.pptx on its third slide, which holds Box and Circle, with Box selected. */
async function openWithBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
}

async function openRotate(tool: FrameLocator): Promise<void> {
	await button(tool, "Arrange").click();
	await item(tool, "Rotate").click();
}

async function centreOf(locator: Locator): Promise<{ x: number; y: number }> {
	const bounds = await locator.boundingBox();
	if (bounds === null) throw new Error("The element is not shown");
	return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

test("turns and flips from the Arrange menu and the Format Shape pane", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await openRotate(tool);
	await item(tool, "More Rotation Options").click();
	await expect(rotation(tool)).toBeFocused();
	await expect(rotation(tool)).toHaveValue("0");
	await openRotate(tool);
	await item(tool, "Rotate Right 90°").click();
	await expect(rotation(tool)).toHaveValue("90");
	await rotation(tool).fill("-45");
	await page.keyboard.press("Enter");
	await expect(rotation(tool)).toHaveValue("315");
	await openRotate(tool);
	await item(tool, "Flip Vertical").click();
	await expect(rotation(tool)).toHaveValue("45");
	await expect(object(tool, "Box").locator(".object-text")).toHaveCSS("rotate", "180deg");

	await editor(tool).focus();
	await page.keyboard.press("Escape");
	await expect(rotation(tool)).toBeDisabled();
	await button(tool, "Arrange").click();
	await expect(item(tool, "Rotate")).toBeDisabled();
});

test("turns with the rotation handle and with Alt and the arrow keys", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await openRotate(tool);
	await item(tool, "More Rotation Options").click();
	const centre = await centreOf(object(tool, "Box"));
	const handle = await centreOf(editor(tool).locator("[data-rotates='Box']"));
	const reach = centre.y - handle.y;

	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(centre.x + reach, centre.y, { steps: 4 });
	await expect(editor(tool).locator(".rotation-drag__place")).toHaveCount(1);
	await page.mouse.up();
	await expect(editor(tool).locator(".rotation-drag__place")).toHaveCount(0);
	await expect.poll(async () => Number(await rotation(tool).inputValue())).toBeCloseTo(90, 0);

	await page.mouse.move(centre.x + reach, centre.y);
	await page.mouse.down();
	await page.keyboard.down("Shift");
	await page.mouse.move(centre.x + reach * 0.75, centre.y - reach * 0.7, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.up("Shift");
	await expect(rotation(tool)).toHaveValue("45");

	await expect(editor(tool)).toBeFocused();
	await page.keyboard.press("Alt+ArrowRight");
	await expect(rotation(tool)).toHaveValue("60");
	await page.keyboard.press("Alt+ArrowLeft");
	await page.keyboard.press("Alt+ArrowLeft");
	await expect(rotation(tool)).toHaveValue("30");
});
