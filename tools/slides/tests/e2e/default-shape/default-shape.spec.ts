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

/** Opens deck.pptx on its third slide, which holds Box and Circle. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await expect(object(tool, "Circle")).toBeVisible();
}

type Place = readonly [x: number, y: number];

/** Gives where points of a slide 960 points wide are in the window. */
async function onSlide(tool: FrameLocator): Promise<(place: Place) => Place> {
	const slide = await editor(tool).locator(".slide-view").boundingBox();
	if (slide === null) throw new Error("The slide is not drawn");
	const scale = slide.width / 960;
	return ([x, y]) => [slide.x + x * scale, slide.y + y * scale];
}

/** Draws the chosen shape between two places on the slide, in points. */
async function draw(page: Page, tool: FrameLocator, from: Place, to: Place): Promise<void> {
	const place = await onSlide(tool);
	await page.mouse.move(...place(from));
	await page.mouse.down();
	await page.mouse.move(...place(to), { steps: 5 });
	await page.mouse.up();
}

async function chooseShape(tool: FrameLocator, category: string, name: string): Promise<void> {
	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, category).click();
	await item(tool, name).last().click();
}

test("makes new shapes look like the one right-clicked", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Circle").click({ button: "right" });
	await expect(item(tool, "Set as Default Text Box")).toHaveCount(0);
	await item(tool, "Set as Default Shape").click();
	await chooseShape(tool, "Rectangles", "Rectangle");
	await draw(page, tool, [60, 430], [200, 510]);
	await expect(outline(tool, "Rectangle 2")).toHaveCSS("fill", "rgb(234, 88, 12)");
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(37, 99, 235)");
});

test("names the action by what is right-clicked", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await chooseShape(tool, "Lines", "Line");
	await draw(page, tool, [60, 450], [300, 450]);
	const place = await onSlide(tool);
	await page.mouse.click(...place([180, 450]), { button: "right" });
	await item(tool, "Set as Default Line").click();
	await button(tool, "Edit").click();
	await expect(item(tool, "Undo Set as Default Shape")).toBeVisible();
	await page.keyboard.press("Escape");
	await button(tool, "Insert").click();
	await item(tool, "Text Box").click();
	await draw(page, tool, [400, 430], [600, 500]);
	await page.keyboard.type("Words");
	await editor(tool).getByText("Words").click({ button: "right" });
	await expect(item(tool, "Set as Default Text Box")).toBeEnabled();
});
