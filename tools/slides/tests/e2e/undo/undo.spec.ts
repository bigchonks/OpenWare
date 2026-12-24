import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const objects = (tool: FrameLocator) => editor(tool).locator("[data-object]");

/** Opens deck.pptx on its third slide, which holds Title 1, Box and Circle, and selects Box. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await expect(objects(tool)).toHaveCount(3);
	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
}

test("undoes, redoes and repeats from the Edit menu, Quick Access and the keys", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await expect(button(tool, "Undo")).toBeDisabled();
	await expect(button(tool, "Undo history")).toBeDisabled();
	await expect(button(tool, "Redo")).toBeDisabled();

	await page.keyboard.press("Control+d");
	await expect(objects(tool)).toHaveCount(4);
	await button(tool, "Undo").hover();
	const tip = tool.getByRole("tooltip", { name: "Undo Duplicate (Ctrl+Z)" });
	await expect(tip).toBeVisible();
	// Whole, though its button is at the side of the window.
	expect(await tip.evaluate((element) => element.getBoundingClientRect().left)).toBeGreaterThan(0);
	await button(tool, "Edit").click();
	await expect(item(tool, "Undo Duplicate")).toBeFocused();
	await expect(item(tool, "Repeat Duplicate")).toBeEnabled();
	await item(tool, "Undo Duplicate").click();
	await expect(objects(tool)).toHaveCount(3);

	await editor(tool).focus();
	await page.keyboard.press("Control+y");
	await expect(objects(tool)).toHaveCount(4);
	await page.keyboard.press("F4");
	await expect(objects(tool)).toHaveCount(5);
	// The last click disables the button, and the keys still work after it.
	await button(tool, "Undo").click();
	await button(tool, "Undo").click();
	await expect(objects(tool)).toHaveCount(3);
	await expect(button(tool, "Undo")).toBeDisabled();
	await page.keyboard.press("Control+y");
	await expect(objects(tool)).toHaveCount(4);
	await button(tool, "Redo").click();
	await expect(objects(tool)).toHaveCount(5);
	await page.keyboard.press("Control+z");
	await expect(objects(tool)).toHaveCount(4);
});

test("undoes several changes from the Undo list", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await page.keyboard.press("Control+d");
	await object(tool, "Circle").click();
	// The click lands in its text.
	await page.keyboard.press("Escape");
	await page.keyboard.press("Delete");
	await expect(object(tool, "Circle")).toHaveCount(0);

	await button(tool, "Undo history").click();
	const list = tool.getByRole("listbox", { name: "Undo list" });
	const changes = list.getByRole("option");
	await expect(changes).toHaveText(["Delete", "Duplicate"]);
	await expect(changes.first()).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(list).toHaveCount(0);
	await expect(button(tool, "Undo history")).toBeFocused();

	await page.keyboard.press("Enter");
	await page.keyboard.press("ArrowDown");
	await expect(changes.nth(1)).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(list).toHaveCount(0);
	await expect(objects(tool)).toHaveCount(3);
	await expect(object(tool, "Circle")).toBeVisible();
	await page.keyboard.press("Control+y");
	await expect(objects(tool)).toHaveCount(4);
	await expect(object(tool, "Circle")).toBeVisible();
});

test("undoes typing and goes on at the text cursor", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const title = object(tool, "Title 1");
	await title.getByText("Numbers").click();
	await page.keyboard.press("End");
	await page.keyboard.type(" for May");
	await expect(title).toContainText("Numbers for May");
	await page.keyboard.press("Control+z");
	await expect(title).toHaveText("Numbers for ");
	await page.keyboard.type("June");
	await expect(title).toContainText("Numbers for June");
});

test("undoes what was typed in the notes", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const notes = tool.getByRole("textbox", { name: "Notes", exact: true });
	await notes.click();
	await page.keyboard.press("Control+End");
	const before = (await notes.textContent()) ?? "";
	await page.keyboard.type(" Thanks");
	await expect(notes).toHaveText(`${before} Thanks`);
	await page.keyboard.press("Control+z");
	await page.keyboard.press("Control+z");
	await expect(notes).toHaveText(before);
	await expect(button(tool, "Undo")).toBeDisabled();
});
