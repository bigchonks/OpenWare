import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const picture = (tool: FrameLocator) => tool.getByRole("group", { name: "Picture 1", exact: true });
const handle = (tool: FrameLocator, name: string) =>
	tool.locator(`.crop-frame__handle[data-handle='${name}']`);

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

/** Drags from the middle of what is shown, by some pixels. */
async function dragBy(page: Page, shown: Locator, across: number, down: number): Promise<void> {
	const { x, y, width, height } = await boxOf(shown);
	const [left, top] = [x + width / 2, y + height / 2];
	await page.mouse.move(left, top);
	await page.mouse.down();
	await page.mouse.move(left + across, top + down, { steps: 4 });
	await page.mouse.up();
}

/** Inserts a picture, which is then selected. */
async function insertPicture(page: Page, tool: FrameLocator): Promise<void> {
	await expect(tool.getByRole("textbox", { name: "Document" })).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "Insert Picture").click();
	await (await chooser).setFiles(fixtureFile("press", "photo.png"));
	await expect(picture(tool)).toBeVisible();
}

async function openCropMenu(tool: FrameLocator): Promise<void> {
	await button(tool, "Picture").click();
	await item(tool, "Crop").click();
}

test("crops by the handles, moves the picture in its frame, and ends on Enter", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertPicture(page, tool);
	await openCropMenu(tool);
	await expectAccessible(page);
	const mode = tool.getByRole("menuitemcheckbox", { name: "Crop", exact: true });
	await expect(mode).toHaveAttribute("aria-checked", "false");
	await mode.click();
	await expect(tool.locator(".crop-frame__handle")).toHaveCount(8);
	const before = await boxOf(picture(tool));
	await dragBy(page, handle(tool, "right"), -80, 0);
	await expect
		.poll(async () => before.width - (await boxOf(picture(tool))).width)
		.toBeCloseTo(80, 0);
	const whole = await boxOf(tool.locator("[data-crop-picture]"));
	expect(whole.width).toBeCloseTo(before.width, 0);
	await dragBy(page, tool.locator("[data-crop-picture]"), 30, 0);
	await expect
		.poll(async () => (await boxOf(tool.locator("[data-crop-picture]"))).x - whole.x)
		.toBeCloseTo(30, 0);
	await page.keyboard.press("Enter");
	await expect(tool.locator(".crop-frame")).toHaveCount(0);
	await expect(button(tool, "Picture")).toBeVisible();
});

test("crops to a ratio and a shape from the menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertPicture(page, tool);
	await openCropMenu(tool);
	await item(tool, "Crop to Shape").click();
	await item(tool, "Basic Shapes").click();
	await expect(item(tool, "Text Box")).toHaveCount(0);
	await item(tool, "Oval").click();
	await expect(picture(tool).locator("clipPath path")).toHaveCount(1);
	await openCropMenu(tool);
	await item(tool, "Aspect Ratio").click();
	await item(tool, "1:1").click();
	const { width, height } = await boxOf(picture(tool));
	expect(width).toBeCloseTo(height, 0);
	await expect(tool.locator(".crop-frame")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(tool.locator(".crop-frame")).toHaveCount(0);
});

test("sets the crop in the Format Picture pane", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertPicture(page, tool);
	const before = await boxOf(picture(tool));
	await button(tool, "Picture").click();
	await item(tool, "Format Picture").click();
	const pane = tool.getByRole("region", { name: "Format Picture" });
	const field = (name: string) => pane.getByRole("spinbutton", { name, exact: true });
	await expect(field("Offset X")).toHaveValue("0");
	await expect(field("Crop left")).toBeDisabled();
	await expectAccessible(page);
	const width = Number(await field("Crop width").inputValue());
	await field("Crop width").fill(String(width / 2));
	await field("Crop width").press("Tab");
	await expect
		.poll(async () => (await boxOf(picture(tool))).width / before.width)
		.toBeCloseTo(0.5, 2);
	await expect(field("Picture width")).toHaveValue(String(width));
	await pane.getByRole("button", { name: "Close" }).click();
	await expect(pane).toHaveCount(0);
});
