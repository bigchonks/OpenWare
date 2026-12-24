import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const show = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide Show" });
const controls = (tool: FrameLocator) => tool.getByRole("toolbar", { name: "Slide Show controls" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const thumbnail = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option", { name, exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(status(tool)).toHaveText("Slide 1 of 3");
}

async function chooseItem(tool: FrameLocator, menu: string, ...items: string[]): Promise<void> {
	await button(tool, menu).click();
	for (const name of items) {
		await tool
			.getByRole("menuitem", { name, exact: true })
			.or(tool.getByRole("menuitemradio", { name, exact: true }))
			.click();
	}
}

test("plays the slides over the whole frame, to the end screen and back", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await thumbnail(tool, "Numbers").click();
	await page.keyboard.press("F5");
	await expect(show(tool)).toBeFocused();
	await expect(show(tool)).toContainText("Quarterly review");
	await expect(button(tool, "File")).toBeHidden();
	await page.keyboard.press("n");
	await expect(show(tool)).toContainText("Agenda");
	await page.keyboard.press("n");
	await expect(show(tool).getByRole("group", { name: "Box" })).toBeVisible();
	await page.keyboard.press("n");
	await expect(show(tool)).toHaveText("End of slide show, click to exit.");
	await page.keyboard.press("Space");
	await expect(show(tool)).toBeHidden();
	await expect(status(tool)).toHaveText("Slide 3 of 3");
	await expect(thumbnail(tool, "Numbers")).toBeFocused();
});

test("goes to slides by number and from the grid, and blanks the screen", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Present").click();
	await page.keyboard.type("3");
	await page.keyboard.press("Enter");
	await expect(show(tool)).toContainText("Numbers");
	await page.keyboard.press("b");
	await expect(show(tool)).toHaveText("");
	await page.keyboard.press("b");
	await expect(show(tool)).toContainText("Numbers");

	await page.keyboard.press("g");
	const grid = tool.getByRole("group", { name: "All slides" });
	await expect(grid.getByRole("button", { name: "Numbers" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(grid).toBeHidden();
	await expect(show(tool)).toBeFocused();
	await page.keyboard.press("g");
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("Enter");
	await expect(show(tool)).toContainText("Agenda");
	await expect(grid).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(status(tool)).toHaveText("Slide 2 of 3");
});

test("shows its controls while the pointer moves and on T", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseItem(tool, "Slide Show", "From Beginning");
	await expect(controls(tool)).toBeHidden();
	await page.keyboard.press("t");
	await expect(controls(tool).getByRole("status", { name: "Slide 1 of 3" })).toBeVisible();
	await page.keyboard.press("t");
	await expect(controls(tool)).toBeHidden();

	await show(tool).hover();
	await controls(tool).getByRole("button", { name: "Next" }).click();
	await expect(controls(tool).getByRole("status")).toHaveText("Slide 2 of 3");
	await show(tool).click();
	await expect(show(tool)).toContainText("Numbers");
	await show(tool).hover({ position: { x: 300, y: 200 } });
	await controls(tool).getByRole("button", { name: "End Show" }).click();
	await expect(show(tool)).toBeHidden();
	await expect(status(tool)).toHaveText("Slide 3 of 3");
});

test("fades an object in on a click", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await thumbnail(tool, "Numbers").click();
	await tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Box" })
		.click({ position: { x: 5, y: 5 } });
	await chooseItem(tool, "Animations", "Entrance", "Fade");
	await button(tool, "Present").click();
	const box = show(tool).getByRole("group", { name: "Box" });
	await expect(show(tool)).toContainText("Numbers");
	await expect(box).toBeHidden();
	await show(tool).click({ position: { x: 20, y: 20 } });
	await expect(box).toBeVisible();
	await expect(box).toHaveCSS("opacity", "1");
	await page.keyboard.press("p");
	await expect(box).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(show(tool)).toBeHidden();
});
