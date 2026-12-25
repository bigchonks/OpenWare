import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const sheet = (tool: FrameLocator, number = 1) =>
	pages(tool).locator(`[data-page="${number - 1}"]`);
const status = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const level = (tool: FrameLocator) => status(tool, "Zoom level");
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Zoom", exact: true });

async function openLong(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await status(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("press", "long.docx"));
	await expect(sheet(tool, 5)).toBeAttached();
}

async function chooseZoom(tool: FrameLocator, name: string): Promise<void> {
	await status(tool, "View").click();
	await tool.getByRole("menuitem", { name: "Zoom", exact: true }).click();
	await tool.getByRole("menuitem", { name, exact: true }).click();
}

async function boxOf(tool: FrameLocator, number?: number) {
	const box = await sheet(tool, number).boundingBox();
	return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

test("steps the zoom with the status bar, the keys, the slider and the wheel", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await expect(level(tool)).toHaveAccessibleDescription("100%");
	const { width } = await boxOf(tool);

	await status(tool, "Zoom In").click();
	await expect(level(tool)).toHaveAccessibleDescription("110%");
	await expect.poll(async () => (await boxOf(tool)).width / width).toBeCloseTo(1.1, 2);
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("Control+Minus");
	await page.keyboard.press("Control+Minus");
	await expect(level(tool)).toHaveAccessibleDescription("90%");
	await page.keyboard.press("Control+Equal");
	await page.keyboard.press("Control+Equal");
	await expect(level(tool)).toHaveAccessibleDescription("110%");
	await page.keyboard.press("Control+Digit0");
	await expect(level(tool)).toHaveAccessibleDescription("100%");

	const slider = tool.getByRole("slider", { name: "Zoom", exact: true });
	await slider.focus();
	await page.keyboard.press("End");
	await expect(level(tool)).toHaveAccessibleDescription("500%");
	await expect(slider).toHaveAttribute("aria-valuetext", "500%");
	await page.keyboard.press("Home");
	await expect(level(tool)).toHaveAccessibleDescription("10%");
	await slider.click();
	await expect(level(tool)).toHaveAccessibleDescription("100%");

	await sheet(tool).hover();
	await page.keyboard.down("Control");
	await page.mouse.wheel(0, -120);
	await expect(level(tool)).toHaveAccessibleDescription("110%");
	await page.mouse.wheel(0, 120);
	await expect(level(tool)).toHaveAccessibleDescription("100%");
	await page.keyboard.up("Control");
	await expectAccessible(page);
});

test("fits the pages to the window from the View menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openLong(page, tool);
	const room = (await pages(tool).boundingBox()) ?? { width: 0, height: 0 };

	await chooseZoom(tool, "Page Width");
	await expect.poll(async () => (await boxOf(tool)).width).toBeGreaterThan(room.width * 0.9);
	expect((await boxOf(tool)).width).toBeLessThan(room.width);
	expect(await pages(tool).evaluate((element) => element.scrollTop)).toBe(0);
	await chooseZoom(tool, "One Page");
	await expect.poll(async () => (await boxOf(tool)).height).toBeLessThan(room.height);
	await chooseZoom(tool, "Multiple Pages");
	await expect.poll(async () => (await boxOf(tool, 2)).x).toBeGreaterThan((await boxOf(tool)).x);
	const [first, second, third] = [await boxOf(tool, 1), await boxOf(tool, 2), await boxOf(tool, 3)];
	expect(second.y).toBeCloseTo(first.y, 0);
	expect(third.x).toBeCloseTo(first.x, 0);
	expect(third.y).toBeGreaterThan(first.y);
	await expect(pages(tool)).toBeFocused();
});

test("keeps the page that shows as the zoom changes, and scrolls across a wide one", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openLong(page, tool);
	await status(tool, "View").click();
	await tool.getByRole("menuitemcheckbox", { name: "Ruler", exact: true }).click();
	await sheet(tool, 3).evaluate((element) => element.scrollIntoView({ block: "start" }));
	await expect(sheet(tool, 3)).toBeInViewport();
	await level(tool).click();
	await dialog(tool).getByRole("spinbutton", { name: "Per cent" }).fill("300");
	await page.keyboard.press("Enter");
	await expect(level(tool)).toHaveAccessibleDescription("300%");
	await expect(sheet(tool, 3)).toBeInViewport();
	await expect(sheet(tool, 2)).not.toBeInViewport();

	const ruler = tool.getByRole("region", { name: "Horizontal ruler" }).locator("> * > *");
	const apart = async () => {
		const [marks, drawn] = [await ruler.boundingBox(), await boxOf(tool, 3)];
		return Math.abs((marks?.x ?? 0) - drawn.x) + Math.abs((marks?.width ?? 0) - drawn.width);
	};
	await expect.poll(apart).toBeLessThan(1);
	await pages(tool).evaluate((element) => element.scrollTo({ left: 0 }));
	await expect.poll(async () => (await boxOf(tool, 3)).x).toBeGreaterThan(0);
	await expect.poll(apart).toBeLessThan(1);
});

test("sets the zoom in the Zoom dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openLong(page, tool);
	await chooseZoom(tool, "Zoom Settings");
	const percent = dialog(tool).getByRole("spinbutton", { name: "Per cent", exact: true });
	const radio = (name: string) => dialog(tool).getByRole("radio", { name, exact: true });
	await expect(percent).toBeFocused();
	await expect(percent).toHaveValue("100");
	await expect(radio("100%")).toBeChecked();
	await expectAccessible(page);

	await radio("200%").check();
	await expect(percent).toHaveValue("200");
	await percent.fill("600");
	await expect(radio("200%")).not.toBeChecked();
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(tool.getByRole("alert")).toHaveText("The number must be between 10 and 500.");
	await percent.fill("75");
	await expect(radio("75%")).toBeChecked();
	await page.keyboard.press("Enter");
	await expect(dialog(tool)).toBeHidden();
	await expect(level(tool)).toHaveAccessibleDescription("75%");
	await expect(pages(tool)).toBeFocused();

	await level(tool).click();
	await expect(percent).toHaveValue("75");
	await radio("Many pages").check();
	await expect(radio("2 x 1 pages")).toBeChecked();
	await radio("2 x 1 pages").focus();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowDown");
	await expect(radio("3 x 2 pages")).toBeChecked();
	await expect(radio("Many pages")).toBeChecked();
	await expectAccessible(page);
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog(tool)).toBeHidden();
	const third = async () => (await boxOf(tool, 3)).y - (await boxOf(tool)).y;
	await expect.poll(third).toBeCloseTo(0, 0);
	await level(tool).click();
	await expect(radio("3 x 2 pages")).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});
