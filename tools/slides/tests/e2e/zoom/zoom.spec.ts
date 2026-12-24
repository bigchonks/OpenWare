import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const level = (tool: FrameLocator) => button(tool, "Zoom level");
const slider = (tool: FrameLocator) => tool.getByRole("slider", { name: "Zoom", exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Zoom", exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const box = (tool: FrameLocator) => editor(tool).getByRole("group", { name: "Box" });

/** Opens deck.pptx at its third slide, which holds the shape Box. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("listbox", { name: "Slides" }).getByRole("option").nth(2).click();
	await expect(box(tool)).toBeVisible();
}

async function chooseInView(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "View").click();
	await tool.getByRole("menuitem", { name, exact: true }).click();
}

/** Sets Per cent in the Zoom dialog. */
async function zoomTo(tool: FrameLocator, percent: number): Promise<void> {
	await level(tool).click();
	await dialog(tool).getByRole("spinbutton", { name: "Per cent" }).fill(String(percent));
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(level(tool)).toHaveAccessibleDescription(`${percent}%`);
}

test("chooses a zoom in the Zoom dialog and fits the slide again", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const fitted = /\d+%/.exec((await level(tool).textContent()) ?? "")?.[0] ?? "";
	const width = (await box(tool).boundingBox())?.width ?? 0;
	await chooseInView(tool, "Zoom");
	await expect(dialog(tool).getByRole("radio", { name: "Fit" })).toBeChecked();
	await dialog(tool).getByRole("radio", { name: "200%" }).check();
	await expect(dialog(tool).getByRole("spinbutton", { name: "Per cent" })).toHaveValue("200");
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(level(tool)).toHaveAccessibleDescription("200%");
	await expect(level(tool)).toHaveAccessibleDescription("200%");
	const zoomed = (await box(tool).boundingBox())?.width ?? 0;
	expect(zoomed / width).toBeCloseTo(200 / Number.parseInt(fitted, 10), 1);

	await level(tool).click();
	await expect(dialog(tool).getByRole("radio", { name: "200%" })).toBeChecked();
	await dialog(tool).getByRole("spinbutton", { name: "Per cent" }).fill("9");
	await page.keyboard.press("Enter");
	await expect(dialog(tool).getByRole("alert")).toHaveText("Per cent must be from 10 to 400.");
	await dialog(tool).getByRole("radio", { name: "50%", exact: true }).check();
	await page.keyboard.press("Enter");
	await expect(level(tool)).toHaveAccessibleDescription("50%");
	await expect(dialog(tool)).toBeHidden();

	await page.keyboard.press("Control+Alt+o");
	await expect(level(tool)).toHaveAccessibleDescription(fitted);
});

test("steps with the keys, the status bar and the wheel", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await zoomTo(tool, 66);
	await page.keyboard.press("Control+=");
	await expect(level(tool)).toHaveAccessibleDescription("70%");
	await button(tool, "Zoom Out").click();
	await button(tool, "Zoom Out").click();
	await expect(level(tool)).toHaveAccessibleDescription("50%");
	await page.keyboard.press("Control+-");
	await expect(level(tool)).toHaveAccessibleDescription("40%");
	await editor(tool).hover();
	await page.keyboard.down("Control");
	await page.mouse.wheel(0, -100);
	await page.keyboard.up("Control");
	await expect(level(tool)).toHaveAccessibleDescription("50%");
	await button(tool, "Fit slide to current window").click();
	await chooseInView(tool, "Zoom");
	await expect(dialog(tool).getByRole("radio", { name: "Fit" })).toBeChecked();
});

test("reaches every item of the View menu in a low window", async ({ page, openTool }) => {
	await page.setViewportSize({ width: 1280, height: 560 });
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await zoomTo(tool, 200);
	await chooseInView(tool, "Fit to Window");
	await expect(level(tool)).not.toHaveAccessibleDescription("200%");
});

test("moves the slider from end to end, with 100% in its middle", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await zoomTo(tool, 400);
	await button(tool, "Zoom In").click();
	await expect(level(tool)).toHaveAccessibleDescription("400%");
	await expect(slider(tool)).toHaveValue("100");
	await zoomTo(tool, 100);
	await expect(slider(tool)).toHaveValue("50");
	await slider(tool).focus();
	await page.keyboard.press("Home");
	await expect(level(tool)).toHaveAccessibleDescription("10%");
	await expect(slider(tool)).toHaveAttribute("aria-valuetext", "10%");
	await button(tool, "Zoom Out").click();
	await expect(level(tool)).toHaveAccessibleDescription("10%");
});

test("scrolls a slide larger than the editor and still selects on it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await zoomTo(tool, 200);
	const scrolled = () =>
		editor(tool).evaluate(({ scrollLeft, scrollTop }) => [scrollLeft, scrollTop]);
	const [left = 0, top = 0] = await scrolled();
	expect(left).toBeGreaterThan(0);
	expect(top).toBeGreaterThan(0);
	await editor(tool).evaluate((element) => element.scrollTo(0, 0));
	await expect.poll(scrolled).toEqual([0, 0]);
	await box(tool).scrollIntoViewIfNeeded();
	await box(tool).click({ position: { x: 5, y: 5 } });
	await expect(editor(tool).locator("[data-sizes='Box']").first()).toBeVisible();
});

test("keeps the zoom of the Slide Sorter apart from Normal view's", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await zoomTo(tool, 66);
	await button(tool, "Slide Sorter").click();
	await expect(level(tool)).toHaveAccessibleDescription("100%");
	await button(tool, "Zoom Out").click();
	await expect(level(tool)).toHaveAccessibleDescription("90%");
	await button(tool, "Reading View").click();
	await expect(button(tool, "Zoom In")).toBeDisabled();
	await expect(slider(tool)).toBeDisabled();
	await button(tool, "Normal").click();
	await expect(level(tool)).toHaveAccessibleDescription("66%");
});
