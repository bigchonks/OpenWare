import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const paths = (tool: FrameLocator, name: string) => object(tool, name).locator("svg > path");
const lineSection = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Format Shape", exact: true })
		.getByRole("region", { name: "Line", exact: true });

/** Opens deck.pptx on its third slide, which holds Box and Circle, and selects Box. */
async function openBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await object(tool, "Box").click({ position: { x: 5, y: 5 } });
}

/** Opens a submenu of the Drawing toolbar's Shape Outline. */
async function openOutlines(tool: FrameLocator, submenu: string): Promise<void> {
	await button(tool, "Shape Outline").click();
	await item(tool, submenu).click();
	await expect(tool.getByRole("menu", { name: submenu, exact: true })).toBeInViewport({ ratio: 1 });
}

/** Draws a line across an empty part of the slide, which is selected then. */
async function drawLine(page: Page, tool: FrameLocator): Promise<void> {
	await button(tool, "Shapes").click();
	await item(tool, "Lines").click();
	await item(tool, "Line").click();
	const slide = await tool.locator(".slide-view").last().boundingBox();
	if (slide === null) throw new Error("The slide is not drawn");
	await page.mouse.move(slide.x + 30, slide.y + slide.height - 30);
	await page.mouse.down();
	await page.mouse.move(slide.x + 230, slide.y + slide.height - 30, { steps: 4 });
	await page.mouse.up();
}

test("outlines a shape from the Format menu and the Drawing toolbar", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await button(tool, "Format").click();
	await expect(item(tool, "Shape Outline")).toBeDisabled();
	await page.keyboard.press("Escape");
	await expect(button(tool, "Shape Outline")).toBeDisabled();

	await openBox(page, tool);
	await button(tool, "Format").click();
	await item(tool, "Shape Outline").click();
	await expect(item(tool, "Arrows")).toBeDisabled();
	await item(tool, "Accent 2").click();
	await expect(paths(tool, "Box")).toHaveCSS("stroke", "rgb(234, 88, 12)");

	await openOutlines(tool, "Weight");
	await expect(choice(tool, "1 pt")).toBeChecked();
	await choice(tool, "3 pt").click();
	await expect(paths(tool, "Box")).toHaveCSS("stroke-width", "3px");
	await openOutlines(tool, "Dashes");
	await choice(tool, "Long Dash Dot").click();
	await expect(paths(tool, "Box")).toHaveCSS("stroke-dasharray", "24px, 9px, 3px, 9px");
	await openOutlines(tool, "Sketched");
	await choice(tool, "Freehand").click();
	await expect(paths(tool, "Box")).toHaveCount(2);

	await button(tool, "Shape Outline").click();
	await item(tool, "More Outline Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Colours" });
	await dialog.getByRole("tab", { name: "Custom" }).click();
	await dialog.getByRole("textbox", { name: "Hex" }).fill("#00FF00");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(paths(tool, "Box").last()).toHaveCSS("stroke", "rgb(0, 255, 0)");
	await button(tool, "Shape Outline").click();
	await item(tool, "No Outline").click();
	await expect(paths(tool, "Box")).toHaveCount(1);
	await expect(paths(tool, "Box")).toHaveCSS("stroke", "none");
});

test("puts arrows on a line", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	await drawLine(page, tool);
	const line = tool.getByRole("group", { name: /^Straight Connector/ });
	await openOutlines(tool, "Arrows");
	await expect(choice(tool, "Arrow Style 1")).toBeChecked();
	await choice(tool, "Arrow Style 9").click();
	await expect(line.locator("svg > marker")).toHaveCount(2);
	await openOutlines(tool, "Arrows");
	await expect(choice(tool, "Arrow Style 9")).toBeChecked();
	await item(tool, "More Arrows").click();
	const section = lineSection(tool);
	await expect(section.getByRole("radio", { name: "Solid line" })).toBeFocused();
	await expect(section.getByRole("combobox", { name: "Begin Arrow type" })).toHaveValue(
		"oval-arrow",
	);
	await section.getByRole("combobox", { name: "End Arrow size" }).selectOption("Wide, long");
	await expect(section.getByRole("combobox", { name: "End Arrow size" })).toHaveValue(
		"large-large",
	);
	await section.getByRole("combobox", { name: "Begin Arrow type" }).selectOption("No Arrow");
	await expect(section.getByRole("combobox", { name: "Begin Arrow size" })).toBeDisabled();
	await expect(line.locator("svg > marker")).toHaveCount(1);
});

test("sets the line in the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	await button(tool, "Format").click();
	await item(tool, "Format Shape").click();
	const section = lineSection(tool);
	await expect(section.getByRole("radio")).toHaveCount(0);
	await section.getByRole("button", { name: "Line", exact: true }).click();
	await expect(section.getByRole("radio", { name: "Solid line" })).toBeChecked();
	await section.getByRole("radio", { name: "No line" }).check();
	await expect(section.getByRole("spinbutton")).toHaveCount(0);
	await section.getByRole("radio", { name: "Solid line" }).check();
	await expect(section.getByRole("combobox", { name: "Compound type" })).toHaveValue("single");
	await expect(section.getByRole("combobox", { name: "End Arrow type" })).toBeDisabled();
	await section.getByRole("spinbutton", { name: "Width" }).fill("6");
	await page.keyboard.press("Enter");
	await section.getByRole("combobox", { name: "Cap type" }).selectOption("Round");
	await section.getByRole("combobox", { name: "Join type" }).selectOption("Bevel");
	await expect(paths(tool, "Box")).toHaveCSS("stroke-width", "6px");
	await expect(paths(tool, "Box")).toHaveCSS("stroke-linejoin", "bevel");
	await section.getByRole("combobox", { name: "Compound type" }).selectOption("Double");
	await expect(paths(tool, "Box")).toHaveCount(3);
	await expect(paths(tool, "Box").last()).toHaveCSS("stroke-width", "2px");
	await section.getByRole("spinbutton", { name: "Transparency" }).fill("50");
	await page.keyboard.press("Enter");
	await expect(paths(tool, "Box").last()).toHaveCSS("stroke", "rgba(37, 99, 235, 0.5)");
	await section.getByRole("spinbutton", { name: "Width" }).fill("");
	await page.keyboard.press("Tab");
	await expect(section.getByRole("spinbutton", { name: "Width" })).toHaveValue("6");
	await section.getByRole("radio", { name: "No line" }).check();
	await expect(paths(tool, "Box")).toHaveCSS("stroke", "none");
});
