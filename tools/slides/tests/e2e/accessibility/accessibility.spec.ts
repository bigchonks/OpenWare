import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const region = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name, exact: true });
const pane = (tool: FrameLocator) => region(tool, "Accessibility");
const results = (tool: FrameLocator) =>
	pane(tool).getByRole("list", { name: "Inspection Results", exact: true });
const item = (tool: FrameLocator, name: string) =>
	results(tool).getByRole("listitem", { name, exact: true });
const option = (tool: FrameLocator, name: string) =>
	region(tool, "Reading Order").getByRole("option", { name, exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
}

async function chooseMenu(tool: FrameLocator, menu: string, name: string): Promise<void> {
	await button(tool, menu).click();
	await tool.getByRole("menuitem", { name, exact: true }).click();
}

/** Chooses one of the fixes of the issue `name`. */
async function fix(tool: FrameLocator, name: string, action: string): Promise<void> {
	await item(tool, name).getByRole("button", { name, exact: true }).click();
	await item(tool, name).getByRole("button", { name: "Recommended actions" }).click();
	await tool.getByRole("menuitem", { name: action, exact: true }).click();
}

async function openReadingOrder(tool: FrameLocator): Promise<void> {
	await button(tool, "Review").click();
	await tool.getByRole("menuitemcheckbox", { name: "Reading Order Pane", exact: true }).click();
}

async function expectOrder(tool: FrameLocator, ...names: string[]): Promise<void> {
	const options = region(tool, "Reading Order").getByRole("option");
	await expect
		.poll(() => options.evaluateAll((all) => all.map((each) => each.getAttribute("title"))))
		.toEqual(names);
}

test("lists what it finds and describes the issue chosen", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseMenu(tool, "Review", "Check Accessibility");
	await expect(item(tool, "Missing alternative text (1)")).toBeVisible();
	await tool.getByRole("option", { name: "Agenda", exact: true }).click();
	const circle = item(tool, "Circle (Slide 3)");
	await circle.getByRole("button", { name: "Circle (Slide 3)" }).click();
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 3 of 3");
	await expect(pane(tool)).toContainText("Screen readers read out a description");
	await circle.getByRole("button", { name: "Recommended actions" }).click();
	await expectAccessible(page);
	await page.keyboard.press("Escape");

	await fix(tool, "Circle (Slide 3)", "Mark as decorative");
	await expect(results(tool)).toHaveText("No accessibility issues found");
	await expect(button(tool, "Accessibility: Good to go")).toBeVisible();
	await expect(button(tool, "Recheck")).toBeFocused();
	await expectAccessible(page);
	await page.keyboard.press("Enter");
	await expect(pane(tool)).toBeVisible();
});

test("opens from the status bar and leads to the Alt Text pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Accessibility: Investigate").click();
	await fix(tool, "Circle (Slide 3)", "Add alt text");
	await expect(tool.getByRole("textbox", { name: "Alt Text", exact: true })).toBeFocused();
	await page.keyboard.type("Orange circle");
	await expect(button(tool, "Accessibility: Good to go")).toBeVisible();
});

test("gives slides a title on them or above them", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "Slide").click();
	await tool.getByRole("menuitem", { name: "Duplicate Slide", exact: true }).click();
	await button(tool, "Accessibility: Investigate").click();
	await expect(item(tool, "Missing slide title (2)")).toBeVisible();
	await fix(tool, "Slide 1", "Add Slide Title");
	await page.keyboard.type("Overview");
	await expect(editor(tool)).toContainText("Overview");
	await fix(tool, "Slide 2", "Add Hidden Slide Title");
	await page.keyboard.type("Summary");
	await expect(results(tool)).toHaveText("No accessibility issues found");
	await expect(tool.getByRole("option", { name: "Summary", exact: true })).toBeVisible();
});

test("turns on the header row of a table", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseMenu(tool, "Insert", "Table");
	await tool.getByRole("menuitem", { name: "Insert Table", exact: true }).click();
	await page.keyboard.press("Enter");
	const headerRow = async () => {
		await button(tool, "Table").click();
		await tool.getByRole("menuitem", { name: "Style Options", exact: true }).hover();
		return tool.getByRole("menuitemcheckbox", { name: "Header Row", exact: true });
	};
	await (await headerRow()).click();
	await button(tool, "Accessibility: Investigate").click();
	await expect(item(tool, "Missing table header (1)")).toBeVisible();
	await fix(tool, "Table 2 (Slide 3)", "Use First Row as Header");
	await expect(item(tool, "Missing table header (1)")).toHaveCount(0);
	await expect(await headerRow()).toHaveAttribute("aria-checked", "true");
});

test("moves objects in the reading order", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openReadingOrder(tool);
	await expectOrder(tool, "Title 1", "Box", "Circle");
	await option(tool, "Circle").click();
	await expect(option(tool, "Circle")).toHaveAttribute("aria-selected", "true");
	await expect(button(tool, "Move Down")).toBeDisabled();
	await expectAccessible(page);
	await button(tool, "Move Up").click();
	await expect(button(tool, "Move Up")).toBeFocused();
	await page.keyboard.press("Enter");
	await expectOrder(tool, "Circle", "Title 1", "Box");
	await expect(option(tool, "Circle")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(option(tool, "Title 1")).toBeFocused();
	await expect(option(tool, "Title 1")).toHaveAttribute("aria-selected", "true");

	await chooseMenu(tool, "Review", "Check Accessibility");
	await expect(item(tool, "Check reading order (1)")).toBeVisible();
	await fix(tool, "Slide 3", "Verify Object Order");
	await option(tool, "Circle").dragTo(option(tool, "Box"), { targetPosition: { x: 20, y: 28 } });
	await expectOrder(tool, "Title 1", "Box", "Circle");
});
