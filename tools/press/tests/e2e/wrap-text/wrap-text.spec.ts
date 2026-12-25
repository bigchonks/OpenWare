import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const rectangle = (tool: FrameLocator) =>
	tool.getByRole("group", { name: "Rectangle 1", exact: true });
const layout = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Layout" });
const options = (tool: FrameLocator) => tool.getByRole("button", { name: "Layout Options" });

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

/** Types some lines, then draws a square with sides of 72 pt on them and leaves it selected. */
async function drawOnText(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("word ".repeat(80));
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await boxOf(tool.locator("[data-page='0']"));
	await page.mouse.click(corner.x + 300, corner.y + 110);
	await expect(rectangle(tool)).toBeVisible();
}

async function openWrap(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await item(tool, "Wrap Text").click();
}

test("wraps text from the Arrange menu, with the style that is on checked", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await expect(item(tool, "Wrap Text")).toBeDisabled();
	await page.keyboard.press("Escape");
	await pages(tool).focus();
	await drawOnText(page, tool);
	await openWrap(tool);
	await expect(choice(tool, "In Front of Text")).toBeChecked();
	await expect(choice(tool, "Move with Text")).toBeChecked();
	await expect(item(tool, "Edit Wrap Points")).toBeDisabled();
	await expectAccessible(page);
	await choice(tool, "Square").click();
	await openWrap(tool);
	await expect(choice(tool, "Square")).toBeChecked();
	await choice(tool, "Fix Position on Page").click();
	await openWrap(tool);
	await expect(choice(tool, "Fix Position on Page")).toBeChecked();
	await choice(tool, "In Line with Text").click();
	await openWrap(tool);
	await expect(choice(tool, "In Line with Text")).toBeChecked();
	await expect(choice(tool, "Move with Text")).toBeDisabled();
	await expect(choice(tool, "Fix Position on Page")).toBeDisabled();
});

test("wraps text from the button beside an object and the right-click menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await drawOnText(page, tool);
	const shape = await boxOf(rectangle(tool));
	const button = await boxOf(options(tool));
	expect(button.x).toBeGreaterThan(shape.x + shape.width);
	expect(Math.abs(button.y - shape.y)).toBeLessThan(4);
	await options(tool).click();
	await expectAccessible(page);
	await choice(tool, "Top and Bottom").click();
	await expect(rectangle(tool)).toBeVisible();
	await options(tool).click();
	await expect(choice(tool, "Top and Bottom")).toBeChecked();
	await item(tool, "See more").click();
	await expect(layout(tool).getByRole("tab", { name: "Text Wrapping" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await page.keyboard.press("Escape");
	await rectangle(tool).click({ button: "right" });
	await item(tool, "Wrap Text").click();
	await choice(tool, "Behind Text").click();
	await options(tool).click();
	await expect(choice(tool, "Behind Text")).toBeChecked();
});

test("sets both tabs of the Layout dialog as one step of Undo", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawOnText(page, tool);
	const before = await boxOf(rectangle(tool));
	await openWrap(tool);
	await item(tool, "More Layout Options").click();
	const dialog = layout(tool);
	const radio = (name: string) => dialog.getByRole("radio", { name, exact: true });
	const box = (name: string) => dialog.getByRole("spinbutton", { name, exact: true });
	await expect(radio("In front of text")).toBeChecked();
	await expect(radio("Left only")).toBeDisabled();
	await expect(box("Left")).toBeDisabled();
	await radio("Square").check();
	await expect(box("Left")).toHaveValue("0.32");
	await expect(box("Top")).toHaveValue("0");
	await radio("Left only").check();
	await box("Top").fill("90");
	await expectAccessible(page);
	await dialog.getByRole("tab", { name: "Size" }).click();
	await box("Absolute height").fill("5.08");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toHaveText(
		"The distance must be between 0 pt and 1584 pt.",
	);
	await dialog.getByRole("tab", { name: "Text Wrapping" }).click();
	await expect(box("Top")).toHaveValue("90");
	await box("Top").fill("0.5");
	await dialog.getByRole("tab", { name: "Size" }).click();
	await expect(box("Absolute height")).toHaveValue("5.08");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	expect((await boxOf(rectangle(tool))).height / before.height).toBeCloseTo(2, 1);
	await page.keyboard.press("Control+z");
	expect((await boxOf(rectangle(tool))).height / before.height).toBeCloseTo(1, 1);
	await rectangle(tool).click();
	await openWrap(tool);
	await expect(choice(tool, "In Front of Text")).toBeChecked();
});

test("a problem in one tab leaves what the other one sets undone", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawOnText(page, tool);
	await options(tool).click();
	await item(tool, "See more").click();
	const dialog = layout(tool);
	await dialog.getByRole("radio", { name: "Tight", exact: true }).check();
	await dialog.getByRole("tab", { name: "Size" }).click();
	await dialog.getByRole("spinbutton", { name: "Absolute height" }).fill("90");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toBeVisible();
	await page.keyboard.press("Escape");
	await options(tool).click();
	await expect(choice(tool, "In Front of Text")).toBeChecked();
});
