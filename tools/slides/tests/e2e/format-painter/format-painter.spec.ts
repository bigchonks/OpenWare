import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const painter = (tool: FrameLocator) =>
	tool.getByRole("menuitemcheckbox", { name: "Format Painter", exact: true });
const slide = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option", { name });

/** Opens deck.pptx at its third slide, which has a Box, a Circle and a title. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await slide(tool, "Numbers").click();
	await expect(object(tool, "Box")).toBeVisible();
}

/** Expects how Format Painter reads in the Edit menu, and closes the menu again. */
async function expectPainter(page: Page, tool: FrameLocator, isOn: boolean): Promise<void> {
	await button(tool, "Edit").click();
	await expect(painter(tool)).toHaveAttribute("aria-checked", String(isOn));
	await page.keyboard.press("Escape");
}

/** The colour that an object is filled with. */
const fillOf = (tool: FrameLocator, name: string) =>
	object(tool, name).locator("path").first().getAttribute("fill");

test("paints one object, with a brush for a pointer until then", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await button(tool, "Edit").click();
	await expect(painter(tool)).toBeDisabled();
	await expect(item(tool, "Lock Format Painter")).toBeDisabled();
	await expect(item(tool, "Copy Formatting")).toBeDisabled();
	await expect(item(tool, "Paste Formatting")).toBeDisabled();
	await page.keyboard.press("Escape");

	await object(tool, "Circle").click();
	await page.keyboard.press("Escape");
	await object(tool, "Circle").click({ position: { x: 12, y: 60 } });
	await button(tool, "Edit").click();
	await expectAccessible(page);
	await painter(tool).click();
	await expect(object(tool, "Box")).toHaveCSS("cursor", /^url/);
	await expectPainter(page, tool, true);
	await object(tool, "Box").click();
	await expect.poll(() => fillOf(tool, "Box")).toBe(await fillOf(tool, "Circle"));
	await expect(object(tool, "Box")).toHaveCSS("cursor", "move");
	await expect(object(tool, "Box")).toHaveText("Box");
	await expectPainter(page, tool, false);
});

test("paints several objects until Escape is pressed", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Circle").click({ position: { x: 12, y: 60 } });
	await button(tool, "Edit").click();
	await item(tool, "Lock Format Painter").click();
	const colour = await fillOf(tool, "Circle");
	await object(tool, "Box").click();
	await object(tool, "Title 1").click();
	await expect.poll(() => fillOf(tool, "Box")).toBe(colour);
	await expect.poll(() => fillOf(tool, "Title 1")).toBe(colour);
	await expectPainter(page, tool, true);
	await page.keyboard.press("Escape");
	await expectPainter(page, tool, false);
});

test("copies and pastes formatting with the keys", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Circle").click({ position: { x: 12, y: 60 } });
	await page.keyboard.press("Control+Alt+c");
	await object(tool, "Box").click({ position: { x: 5, y: 5 } });
	await page.keyboard.press("Control+Alt+v");
	await expect.poll(() => fillOf(tool, "Box")).toBe(await fillOf(tool, "Circle"));
});

test("paints all the text that a drag selects", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await slide(tool, "Quarterly review").click();
	const title = object(tool, "Title 1").locator("p");
	await title.dblclick({ position: { x: 20, y: 20 } });
	await page.keyboard.press("Control+b");
	await button(tool, "Edit").click();
	await painter(tool).click();
	const box = await title.boundingBox();
	if (box === null) throw new Error("The title is not shown");
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + box.width - 2, y);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.8, y, { steps: 4 });
	await page.mouse.move(box.x + box.width * 0.62, y, { steps: 4 });
	await page.mouse.up();
	const bold = title.locator("span").filter({ hasText: /\w/ });
	await expect(bold.last()).toHaveCSS("font-weight", "700");
	await expectPainter(page, tool, false);
	await expect(title).toHaveText("Quarterly review");
	expect((await bold.last().textContent())?.length).toBeGreaterThan(3);
});
