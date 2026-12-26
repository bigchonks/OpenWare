import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const pane = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Format Shape", exact: true });
const tab = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("tab", { name, exact: true });
const number = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("spinbutton", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Box and Circle, with Box selected. */
async function openWithBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
}

test("sizes and places objects, and follows the selection", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await button(tool, "Format").click();
	await item(tool, "Size and Position").click();
	await expect(tab(tool, "Shape Options")).toHaveAttribute("aria-selected", "true");
	await expect(tab(tool, "Size & Properties")).toHaveAttribute("aria-selected", "true");
	const before = Number(await number(tool, "Width").inputValue());

	await pane(tool).getByRole("checkbox", { name: "Lock aspect ratio" }).check();
	await number(tool, "Scale Width").fill("50");
	await page.keyboard.press("Enter");
	await expect(number(tool, "Scale Width")).toHaveValue("100");
	await expect
		.poll(async () => Number(await number(tool, "Width").inputValue()))
		.toBeCloseTo(before / 2, 1);
	await button(tool, "Position").click();
	await pane(tool)
		.getByRole("combobox", { name: "Horizontal position from" })
		.selectOption("Centre");
	await number(tool, "Horizontal position").fill("0");
	await page.keyboard.press("Enter");
	await pane(tool)
		.getByRole("combobox", { name: "Horizontal position from" })
		.selectOption("Top Left Corner");
	await expect(number(tool, "Horizontal position")).not.toHaveValue("0");

	const height = await number(tool, "Height").inputValue();
	await object(tool, "Circle").click();
	await expect(number(tool, "Height")).not.toHaveValue(height);
	await expect(pane(tool).getByRole("checkbox", { name: "Lock aspect ratio" })).not.toBeChecked();
});

test("moves between the tabs with the keyboard, and opens from an object's menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await object(tool, "Box").click({ button: "right", position: { x: 8, y: 8 } });
	await item(tool, "Format Shape").click();
	await tab(tool, "Fill & Line").press("ArrowRight");
	await expect(tab(tool, "Effects")).toBeFocused();
	await expect(button(tool, "3-D Format")).toBeDisabled();
	await tab(tool, "Shape Options").press("ArrowRight");
	await expect(tab(tool, "Text Options")).toBeFocused();
	await tab(tool, "Text Box").click();
	await pane(tool).getByRole("combobox", { name: "Vertical alignment" }).selectOption("Bottom");
	await button(tool, "Format").click();
	await item(tool, "Align Text").click();
	await expect(tool.getByRole("menuitemradio", { name: "Bottom", exact: true })).toBeChecked();
});
