import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const outline = (tool: FrameLocator, name: string) => object(tool, name).locator("svg > path");
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Format Shape" });

/** Opens deck.pptx on its third slide, which holds Box and Circle. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
}

async function selectBox(tool: FrameLocator): Promise<void> {
	await object(tool, "Box").click({ position: { x: 5, y: 5 } });
}

async function openFills(tool: FrameLocator): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Shape Fill").click();
}

/** Asserts that the menu `name` shows whole inside the window. */
async function expectInWindow(tool: FrameLocator, name: string): Promise<void> {
	await expect(tool.getByRole("menu", { name, exact: true })).toBeInViewport({ ratio: 1 });
}

test("fills a shape from the Format menu and the Drawing toolbar", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await expect(button(tool, "Shape Fill")).toBeDisabled();
	await openFills(tool);
	for (const name of ["Accent 1", "Dark Red", "No Fill", "More Fill Colours", "Eyedropper"]) {
		await expect(item(tool, name)).toBeDisabled();
	}
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await selectBox(tool);
	await openFills(tool);
	await expectInWindow(tool, "Shape Fill");
	await item(tool, "Accent 2").click();
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(234, 88, 12)");
	await button(tool, "Shape Fill").click();
	await expectInWindow(tool, "Shape Fill");
	await item(tool, "No Fill").click();
	await expect(outline(tool, "Box")).toHaveCSS("fill", "none");
});

test("fills with any colour and one picked from the slide", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	const circle = await object(tool, "Circle").boundingBox();
	if (circle === null) throw new Error("Circle is not drawn");
	await selectBox(tool);
	await button(tool, "Shape Fill").click();
	await item(tool, "More Fill Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Colours" });
	await dialog.getByRole("tab", { name: "Custom" }).click();
	await expect(dialog.getByRole("textbox", { name: "Hex" })).toHaveValue("#2563EB");
	await dialog.getByRole("textbox", { name: "Hex" }).fill("#00FF00");
	await dialog.getByRole("spinbutton", { name: "Transparency" }).fill("25");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(outline(tool, "Box")).toHaveCSS("fill", /^rgba\(0, 255, 0, 0\.7/);

	await button(tool, "Shape Fill").click();
	await expect(
		tool.getByRole("group", { name: "Recent Colours" }).getByRole("menuitem"),
	).toHaveAccessibleName("#00FF00");
	await item(tool, "Eyedropper").click();
	await page.mouse.click(circle.x + circle.width / 2, circle.y + circle.height / 2);
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(234, 88, 12)");
});

test("sets the fill in the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await selectBox(tool);
	await button(tool, "Format").click();
	await item(tool, "Format Shape").click();
	const radio = (name: string) => pane(tool).getByRole("radio", { name, exact: true });
	await expect(radio("Solid fill")).toBeChecked();
	await pane(tool).getByRole("spinbutton", { name: "Transparency" }).fill("40");
	await page.keyboard.press("Enter");
	await expect(outline(tool, "Box")).toHaveCSS("fill", /^rgba\(37, 99, 235, 0\.6/);
	await pane(tool).getByRole("slider", { name: "Transparency" }).press("ArrowRight");
	await expect(pane(tool).getByRole("spinbutton", { name: "Transparency" })).toHaveValue("41");
	await pane(tool).getByRole("button", { name: "Colour", exact: true }).click();
	await expectInWindow(tool, "Colour");
	await item(tool, "Accent 3").click();
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(22, 163, 74)");

	await radio("No fill").check();
	await expect(outline(tool, "Box")).toHaveCSS("fill", "none");
	await expect(pane(tool).getByRole("slider")).toHaveCount(0);
	await radio("Slide background fill").check();
	await expect(radio("Slide background fill")).toBeChecked();
	await expect(object(tool, "Box").locator(".background-fill__slide")).toHaveCSS(
		"background-color",
		"rgb(255, 255, 255)",
	);
	await radio("Solid fill").check();
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(37, 99, 235)");

	await page.keyboard.press("Escape");
	await object(tool, "Title 1").click({ position: { x: 5, y: 5 } });
	await expect(radio("No fill")).toBeChecked();
	await pane(tool).getByRole("button", { name: "Close", exact: true }).click();
	await expect(pane(tool)).toBeHidden();
	await expect(editor(tool)).toBeFocused();
});
