import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Selection", exact: true });
const paneButton = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("button", { name, exact: true });
const list = (tool: FrameLocator) => pane(tool).getByRole("list", { name: "Objects" });
const row = (tool: FrameLocator, name: string) =>
	list(tool).getByRole("listitem", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Title 1, Box and Circle, with the Selection pane. */
async function openPane(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await button(tool, "Arrange").click();
	await tool.getByRole("menuitemcheckbox", { name: "Selection Pane", exact: true }).click();
	await expectListed(tool, "Circle", "Box", "Title 1");
}

async function expectListed(tool: FrameLocator, ...names: string[]): Promise<void> {
	const items = list(tool).getByRole("listitem");
	await expect
		.poll(() => items.evaluateAll((all) => all.map((each) => each.getAttribute("aria-label"))))
		.toEqual(names);
}

test("opens from the menu and closes with its keys and its button", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await expectAccessible(page);
	await page.keyboard.press("Alt+F10");
	await expect(pane(tool)).toHaveCount(0);
	await page.keyboard.press("Control+F10");
	await expect(pane(tool)).toBeVisible();
	await paneButton(tool, "Close").click();
	await expect(pane(tool)).toHaveCount(0);
	await expect(editor(tool)).toBeFocused();
});

test("selects objects by a click, and more with Ctrl", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await row(tool, "Box").click();
	await expect(paneButton(tool, "Box")).toHaveAttribute("aria-pressed", "true");
	await paneButton(tool, "Circle").click({ modifiers: ["Control"] });
	await expect(paneButton(tool, "Box")).toHaveAttribute("aria-pressed", "true");
	await expect(paneButton(tool, "Circle")).toHaveAttribute("aria-pressed", "true");
	await expect(paneButton(tool, "Title 1")).toHaveAttribute("aria-pressed", "false");
});

test("renames an object with F2 or a double-click", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await paneButton(tool, "Box").click();
	await page.keyboard.press("F2");
	await expect(pane(tool).getByRole("textbox", { name: "Object name" })).toBeFocused();
	await expectAccessible(page);
	await page.keyboard.type("Square");
	await page.keyboard.press("Enter");
	await expectListed(tool, "Circle", "Square", "Title 1");
	await expect(paneButton(tool, "Square")).toBeFocused();
	await expect(paneButton(tool, "Square")).toHaveAttribute("aria-pressed", "true");

	await paneButton(tool, "Square").dblclick();
	await page.keyboard.type("Circle");
	await page.keyboard.press("Enter");
	await expect(tool.getByRole("alert")).toContainText("Circle");
	await expectListed(tool, "Circle", "Square", "Title 1");

	await paneButton(tool, "Square").dblclick();
	await page.keyboard.type("Other");
	await page.keyboard.press("Escape");
	await expectListed(tool, "Circle", "Square", "Title 1");
	await expect(paneButton(tool, "Square")).toBeFocused();
});

test("hides and shows objects one by one and all at once", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await expect(paneButton(tool, "Show All")).toBeDisabled();
	await row(tool, "Circle").getByRole("button", { name: "Hide", exact: true }).click();
	await expect(object(tool, "Circle")).toHaveCount(0);
	await expect(object(tool, "Box")).toBeVisible();
	await expect(
		row(tool, "Circle").getByRole("button", { name: "Show", exact: true }),
	).toBeFocused();
	await expectAccessible(page);
	await paneButton(tool, "Hide All").click();
	await expect(editor(tool).locator("[data-object]")).toHaveCount(0);
	await expect(paneButton(tool, "Hide All")).toBeDisabled();
	await paneButton(tool, "Show All").click();
	await expect(editor(tool).locator("[data-object]")).toHaveCount(3);
});

test("reorders objects by their keys, buttons and dragging", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await paneButton(tool, "Title 1").click();
	await page.keyboard.press("Control+Shift+F");
	await expectListed(tool, "Circle", "Title 1", "Box");
	await expect(paneButton(tool, "Title 1")).toBeFocused();
	await page.keyboard.press("Control+Shift+B");
	await expectListed(tool, "Circle", "Box", "Title 1");
	await paneButton(tool, "Bring Forward").click();
	await expectListed(tool, "Circle", "Title 1", "Box");
	await paneButton(tool, "Send Backward").click();
	await expectListed(tool, "Circle", "Box", "Title 1");
	await row(tool, "Title 1").dragTo(row(tool, "Circle"), { targetPosition: { x: 60, y: 3 } });
	await expectListed(tool, "Title 1", "Circle", "Box");
});

test("lists a group's objects below it and collapses them", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await paneButton(tool, "Box").click();
	await paneButton(tool, "Circle").click({ modifiers: ["Control"] });
	await page.keyboard.press("Control+G");
	await expectListed(tool, "Group 2", "Circle", "Box", "Title 1");
	await expectAccessible(page);
	const arrow = paneButton(tool, "Objects in Group 2");
	await arrow.click();
	await expect(arrow).toHaveAttribute("aria-expanded", "false");
	await expectListed(tool, "Group 2", "Title 1");
	await page.keyboard.press("Alt+Shift+Digit9");
	await expectListed(tool, "Group 2", "Circle", "Box", "Title 1");
	await page.keyboard.press("Alt+Shift+Digit1");
	await expectListed(tool, "Group 2", "Title 1");
	await page.keyboard.press("Alt+Shift+Digit9");
	await row(tool, "Box").dragTo(row(tool, "Circle"), { targetPosition: { x: 80, y: 3 } });
	await expectListed(tool, "Group 2", "Box", "Circle", "Title 1");
	await row(tool, "Group 2").getByRole("button", { name: "Hide", exact: true }).click();
	await expect(row(tool, "Box").getByRole("button", { name: "Show", exact: true })).toBeVisible();
	await expect(object(tool, "Box")).toHaveCount(0);
});
