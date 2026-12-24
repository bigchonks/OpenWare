import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const options = (tool: FrameLocator) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option");
const option = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Title 1, Box and Circle. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await option(tool, "Numbers").click();
	await expectObjects(tool, "Title 1", "Box", "Circle");
}

/** Checks the objects of the slide editor, back to front. */
async function expectObjects(tool: FrameLocator, ...names: string[]): Promise<void> {
	const objects = editor(tool).locator("[data-object]");
	await expect
		.poll(() => objects.evaluateAll((all) => all.map((each) => each.getAttribute("aria-label"))))
		.toEqual(names);
}

async function selectBox(tool: FrameLocator): Promise<void> {
	await object(tool, "Box").click({ position: { x: 3, y: 3 } });
}

test("copies, cuts, duplicates and deletes objects with the keys", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await selectBox(tool);
	await page.keyboard.press("ControlOrMeta+c");
	await page.keyboard.press("ControlOrMeta+v");
	await expectObjects(tool, "Title 1", "Box", "Circle", "Rectangle 2");
	await page.keyboard.press("ControlOrMeta+d");
	await expectObjects(tool, "Title 1", "Box", "Circle", "Rectangle 2", "Rectangle 3");
	await page.keyboard.press("Delete");
	await expectObjects(tool, "Title 1", "Box", "Circle", "Rectangle 2");
	await selectBox(tool);
	await page.keyboard.press("ControlOrMeta+x");
	await expectObjects(tool, "Title 1", "Circle", "Rectangle 2");
	await option(tool, "Agenda").click();
	await page.keyboard.press("ControlOrMeta+v");
	await expect(object(tool, "Box")).toBeVisible();
	await page.keyboard.press("Backspace");
	await expect(object(tool, "Box")).toHaveCount(0);
});

test("copies, cuts and pastes slides in the thumbnail pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await option(tool, "Agenda").click();
	await page.keyboard.press("ControlOrMeta+x");
	await expect(options(tool)).toHaveCount(2);
	await expect(option(tool, "Numbers")).toBeFocused();
	await page.keyboard.press("ControlOrMeta+v");
	await expect(options(tool)).toHaveCount(3);
	await expect(options(tool).nth(2)).toHaveAttribute("aria-label", "Agenda");
	await expect(option(tool, "Agenda")).toBeFocused();
	await page.keyboard.press("Backspace");
	await expect(options(tool)).toHaveCount(2);
});

test("edits from the Edit menu and the menus of a right-click", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await editor(tool).focus();
	await page.keyboard.press("Escape");
	await button(tool, "Edit").click();
	for (const name of ["Cut", "Copy", "Duplicate", "Delete"]) {
		await expect(item(tool, name)).toBeDisabled();
	}
	await expect(item(tool, "Paste")).toBeEnabled();
	await page.keyboard.press("Escape");

	await selectBox(tool);
	await button(tool, "Edit").click();
	await item(tool, "Copy").click();
	await button(tool, "Edit").click();
	await item(tool, "Paste").click();
	await expectObjects(tool, "Title 1", "Box", "Circle", "Rectangle 2");
	await object(tool, "Circle").click({ button: "right" });
	await item(tool, "Cut").click();
	await expectObjects(tool, "Title 1", "Box", "Rectangle 2");
	await editor(tool).click({ button: "right", position: { x: 40, y: 40 } });
	const menu = tool.getByRole("menu", { name: "Slide", exact: true });
	await expect(menu.getByRole("menuitem")).toHaveCount(1);
	await menu.getByRole("menuitem", { name: "Paste", exact: true }).click();
	await expectObjects(tool, "Title 1", "Box", "Rectangle 2", "Circle");
	// What a menu copied is what the browser's own Paste brings too.
	await page.keyboard.press("ControlOrMeta+v");
	await expect(editor(tool).locator("[data-object]")).toHaveCount(5);
});

test("leaves the keys of notes and boxes to them", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const notes = tool.getByRole("textbox", { name: "Notes" });
	await notes.click();
	await page.keyboard.type("Say this");
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.press("ControlOrMeta+c");
	await page.keyboard.press("Backspace");
	await expect(notes).toHaveText("");
	await page.keyboard.press("ControlOrMeta+v");
	await expect(notes).toHaveText("Say this");
	await expect(options(tool)).toHaveCount(3);

	// The text of the notes, copied outside of the slide, comes as a new text box.
	await editor(tool).focus();
	await selectBox(tool);
	await page.keyboard.press("ControlOrMeta+v");
	await expect(editor(tool).locator("[data-object]")).toHaveCount(4);
	await expect(editor(tool).locator("[data-object]").last()).toContainText("Say this");
});
