import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const object = (tool: FrameLocator, name: string) => tool.getByRole("group", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Format Shape" });

/** Chooses an item of a submenu of the Insert menu. */
async function insert(tool: FrameLocator, ...path: string[]): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await button(tool, "Insert").click();
	for (const name of path) await item(tool, name).click();
}

/** Drags over the first page, from and to points in pixels from its corner. */
async function drag(
	page: Page,
	tool: FrameLocator,
	from: [number, number],
	to: [number, number],
): Promise<void> {
	const corner = await tool.locator("[data-page='0']").boundingBox();
	const [left, top] = [corner?.x ?? 0, corner?.y ?? 0];
	await page.mouse.move(left + from[0], top + from[1]);
	await page.mouse.down();
	await page.mouse.move(left + to[0], top + to[1], { steps: 4 });
	await page.mouse.up();
}

test("inserts a ready-made text box whose sample text typing replaces", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insert(tool, "Text Box");
	await expect(item(tool, "Side Panel (Right)")).toBeVisible();
	await expectAccessible(page);
	await item(tool, "Banner Quote").click();
	const box = object(tool, "Text Box 1");
	await expect(box).toContainText("Type a quote or a summary here.");
	await page.keyboard.type("Hello");
	await expect(box).toContainText("Hello");
	await expect(box).not.toContainText("quote");
	await button(tool, "Insert").click();
	await expect(item(tool, "Text Box")).toBeDisabled();
});

test("draws a text box to type in", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insert(tool, "Text Box", "Draw Text Box");
	await drag(page, tool, [150, 150], [350, 250]);
	await page.keyboard.type("Inside");
	await expect(object(tool, "Text Box 1")).toContainText("Inside");
});

test("adds text to a shape by its right-click menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insert(tool, "Shapes", "Rectangles", "Rectangle");
	await drag(page, tool, [150, 150], [350, 250]);
	const shape = object(tool, "Rectangle 1");
	await shape.click({ button: "right" });
	await item(tool, "Add Text").click();
	await page.keyboard.type("Sales");
	await expect(shape).toContainText("Sales");
	await shape.click({ button: "right", position: { x: 10, y: 10 } });
	await expect(item(tool, "Edit Text")).toBeVisible();
	await expectAccessible(page);
});

test("turns the text of a box, which a click still finds", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insert(tool, "Text Box", "Draw Text Box");
	await drag(page, tool, [150, 150], [350, 300]);
	await page.keyboard.type("Turned");
	await button(tool, "Shape").click();
	await item(tool, "Text Direction").click();
	await expect(choice(tool, "Horizontal")).toHaveAttribute("aria-checked", "true");
	await choice(tool, "Rotate all text 90°").click();
	const word = object(tool, "Text Box 1").getByText("Turned");
	await expect
		.poll(async () => {
			const area = await word.boundingBox();
			return (area?.height ?? 0) > (area?.width ?? 0);
		})
		.toBe(true);
	const area = await word.boundingBox();
	const [x, top] = [(area?.x ?? 0) + (area?.width ?? 0) / 2, area?.y ?? 0];
	await page.mouse.click(x, top + (area?.height ?? 0) + 4);
	await page.keyboard.type("!");
	await expect(object(tool, "Text Box 1")).toContainText("Turned!");
	await page.mouse.click(x, top + 1);
	await page.keyboard.type("?");
	await expect(object(tool, "Text Box 1")).toContainText("?Turned!");
});

test("sets how the text sits in the pane, which follows the selection", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insert(tool, "Text Box", "Draw Text Box");
	await drag(page, tool, [150, 150], [350, 300]);
	const box = object(tool, "Text Box 1");
	const before = await box.boundingBox();
	await button(tool, "Shape").click();
	await item(tool, "Text Direction").click();
	await item(tool, "Text Direction Options").click();
	const section = pane(tool).getByRole("group", { name: "Text Box" });
	const alignment = section.getByRole("combobox", { name: "Vertical alignment" });
	await expect(alignment).toBeFocused();
	await expect(alignment).toHaveValue("top");
	await alignment.selectOption("Bottom");
	await expect(section.getByRole("spinbutton", { name: "Left margin" })).toHaveValue("0.25");
	await section.getByRole("spinbutton", { name: "Top margin" }).fill("1");
	await section.getByRole("checkbox", { name: "Resize shape to fit text" }).check();
	await expect
		.poll(async () => (await box.boundingBox())?.height)
		.toBeLessThan((before?.height ?? 0) - 20);
	await expect(section.getByRole("checkbox", { name: "Wrap text in shape" })).toBeChecked();
	await expectAccessible(page);
	const margin = section.getByRole("spinbutton", { name: "Right margin" });
	await margin.fill("60");
	await margin.press("Enter");
	await expect(tool.getByRole("alert")).toContainText("must be between 0 pt and 1584 pt.");
	await margin.press("Escape");
	await expect(pages(tool)).toBeFocused();
	await pages(tool).press("Control+Home");
	await tool.locator("[data-page='0']").click({ position: { x: 400, y: 700 } });
	await expect(section).toHaveCount(0);
	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toHaveCount(0);
});

test("chooses the alignment of the text in the Shape menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insert(tool, "Text Box", "Simple Text Box");
	await button(tool, "Shape").click();
	await item(tool, "Align Text").click();
	await expect(choice(tool, "Top")).toHaveAttribute("aria-checked", "true");
	await expectAccessible(page);
	await choice(tool, "Middle").click();
	await button(tool, "Shape").click();
	await item(tool, "Align Text").click();
	await expect(choice(tool, "Middle")).toHaveAttribute("aria-checked", "true");
});
