import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const preset = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const pane = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Format Shape", exact: true });
const field = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("spinbutton", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Box and Circle. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
}

/** How far below an object its shadow lies, in pixels. */
async function shadowDrop(tool: FrameLocator, name: string): Promise<number> {
	const editor = tool.getByRole("region", { name: "Slide editor" });
	const shadow = await editor.locator(".object-copy__content").boundingBox();
	const shape = await object(tool, name).boundingBox();
	if (shadow === null || shape === null) throw new Error("The shape and its shadow are shown");
	return shadow.y - shape.y;
}

/** Opens the menu of an effect in Format > Shape Effects. */
async function openEffect(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Shape Effects").click();
	await item(tool, name).click();
	await expect(tool.getByRole("menu", { name, exact: true })).toBeInViewport({ ratio: 1 });
}

test("gives a shape effects from the menus", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Box").click({ position: { x: 5, y: 5 } });

	await openEffect(tool, "Shadow");
	await expectAccessible(page);
	await preset(tool, "Offset: Bottom Right").click();
	// The preset lies about 2 points below, which are fewer pixels as the slide is shown smaller.
	const drop = await shadowDrop(tool, "Box");
	expect(drop).toBeGreaterThan(0);
	expect(drop).toBeLessThan(4);
	await openEffect(tool, "Shadow");
	await expect(preset(tool, "Offset: Bottom Right")).toBeChecked();
	await preset(tool, "No Shadow").click();

	await openEffect(tool, "Reflection");
	await preset(tool, "Half Reflection: Touching").click();
	await openEffect(tool, "Glow");
	await preset(tool, "Glow: 5 pt; Accent colour 1").click();
	await openEffect(tool, "Soft Edges");
	await preset(tool, "5 pt").click();
	await openEffect(tool, "Soft Edges");
	await expect(preset(tool, "5 pt")).toBeChecked();
});

test("sets a shadow in the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Circle").click();
	await openEffect(tool, "Shadow");
	await item(tool, "Shadow Options").click();
	await expect(field(tool, "Transparency")).toBeFocused();
	await expect(field(tool, "Blur")).toHaveValue("");

	await button(tool, "Presets").click();
	await preset(tool, "Offset: Bottom Right").click();
	await expect(field(tool, "Angle")).toHaveValue("45");
	await field(tool, "Angle").fill("90");
	await page.keyboard.press("Enter");
	await field(tool, "Distance").fill("8");
	await page.keyboard.press("Enter");
	await expect(field(tool, "Blur")).toHaveValue("4");
	await expectAccessible(page);

	await openEffect(tool, "Shadow");
	await expect(preset(tool, "Offset: Bottom Right")).not.toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await button(tool, "Undo").click();
	await expect(field(tool, "Distance")).toHaveValue("3");
});
