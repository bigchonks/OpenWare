import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const cropItem = (tool: FrameLocator) =>
	tool.getByRole("menuitemcheckbox", { name: "Crop", exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const picture = (tool: FrameLocator) =>
	editor(tool).getByRole("group", { name: "Picture 3", exact: true });
const handles = (tool: FrameLocator) => editor(tool).locator("[data-crops]");

async function insertPhoto(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "Insert Picture").click();
	await (await chooser).setFiles(fixtureFile("slides", "photo.png"));
	await expect(picture(tool)).toBeVisible();
}

async function openCropMenu(tool: FrameLocator): Promise<void> {
	await button(tool, "Picture").click();
	await item(tool, "Crop").click();
}

async function boundsOf(tool: FrameLocator) {
	const bounds = await picture(tool).boundingBox();
	if (bounds === null) throw new Error("The picture does not show");
	return bounds;
}

/** Drags from a point of the window by some pixels. */
async function drag(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 4 });
	await page.mouse.up();
}

test("crops a picture by its handles and moves it inside its frame", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await openCropMenu(tool);
	await cropItem(tool).click();
	await expect(handles(tool)).toHaveCount(8);

	const before = await boundsOf(tool);
	const middle = before.y + before.height / 2;
	await drag(page, { x: before.x + 3, y: middle }, { x: 40, y: 0 });
	await expect.poll(async () => (await boundsOf(tool)).width).toBeCloseTo(before.width - 40, 0);
	const cropped = await boundsOf(tool);
	expect(cropped.x).toBeCloseTo(before.x + 40, 0);

	const image = picture(tool).locator("image");
	const x = async () => Number(await image.getAttribute("x"));
	const start = await x();
	await drag(page, { x: cropped.x + 60, y: middle }, { x: 20, y: 0 });
	await expect.poll(x).toBeGreaterThan(start + 5);
	expect((await boundsOf(tool)).width).toBeCloseTo(cropped.width, 0);

	await page.keyboard.press("Escape");
	await expect(handles(tool)).toHaveCount(0);
	await expect(button(tool, "Picture")).toBeVisible();
});

test("ends crop mode on Enter, on a click beside the picture and with Crop", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	const start = async () => {
		await picture(tool).click({ button: "right" });
		await tool.getByRole("menu", { name: "Object", exact: true }).waitFor();
		await item(tool, "Crop").click();
		await expect(handles(tool)).toHaveCount(8);
	};
	await start();
	await page.keyboard.press("Enter");
	await expect(handles(tool)).toHaveCount(0);

	await start();
	const { x, y } = await boundsOf(tool);
	await page.mouse.click(x - 40, y - 20);
	await expect(handles(tool)).toHaveCount(0);

	await start();
	await openCropMenu(tool);
	await expect(cropItem(tool)).toHaveAttribute("aria-checked", "true");
	await cropItem(tool).click();
	await expect(handles(tool)).toHaveCount(0);
});

test("crops to a shape and to proportions from the menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await openCropMenu(tool);
	await item(tool, "Crop to Shape").click();
	await item(tool, "Basic Shapes").click();
	await item(tool, "Oval").click();
	await openCropMenu(tool);
	await item(tool, "Aspect Ratio").click();
	await item(tool, "1:1").click();
	await expect(handles(tool)).toHaveCount(8);
	const { width, height } = await boundsOf(tool);
	expect(width / height).toBeCloseTo(1, 1);
	await openCropMenu(tool);
	await item(tool, "Fit").click();
	await expect(handles(tool)).toHaveCount(8);
});

test("sets the crop in the Format Picture pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await picture(tool).click({ button: "right" });
	await item(tool, "Size and Position").click();
	const pane = tool.getByRole("region", { name: "Format Picture", exact: true });
	await pane.getByRole("tab", { name: "Picture", exact: true }).click();
	const field = (name: string) => pane.getByRole("spinbutton", { name, exact: true });
	const width = await field("Crop width").inputValue();
	expect(await field("Picture width").inputValue()).toBe(width);
	await field("Crop width").fill(String(Number(width) / 2));
	await field("Crop width").press("Enter");
	await expect(field("Picture width")).toHaveValue(width);
	await expect.poll(async () => Number(await field("Offset X").inputValue())).toBeGreaterThan(0);
	const { width: shown, height } = await boundsOf(tool);
	expect(shown / height).toBeCloseTo(2 / 3, 1);
});
