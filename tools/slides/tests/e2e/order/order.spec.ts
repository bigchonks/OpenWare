import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Title 1, Box and Circle. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await expectOrder(tool, "Title 1", "Box", "Circle");
}

/** Checks the objects of the slide editor, back to front. */
async function expectOrder(tool: FrameLocator, ...names: string[]): Promise<void> {
	const objects = editor(tool).locator("[data-object]");
	await expect
		.poll(() => objects.evaluateAll((all) => all.map((each) => each.getAttribute("aria-label"))))
		.toEqual(names);
}

test("changes the order from the Arrange menu and with its shortcuts", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Arrange").click();
	await expect(item(tool, "Bring to Front")).toBeDisabled();
	await page.keyboard.press("Escape");

	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
	await button(tool, "Arrange").click();
	await item(tool, "Bring to Front").click();
	await expectOrder(tool, "Title 1", "Circle", "Box");
	await editor(tool).focus();
	await page.keyboard.press("Control+BracketLeft");
	await expectOrder(tool, "Title 1", "Box", "Circle");
	await page.keyboard.press("Control+Shift+BracketLeft");
	await expectOrder(tool, "Box", "Title 1", "Circle");
	await page.keyboard.press("Control+BracketRight");
	await expectOrder(tool, "Title 1", "Box", "Circle");
	await page.keyboard.press("Control+Shift+BracketRight");
	await expectOrder(tool, "Title 1", "Circle", "Box");
});

test("goes on editing text whose object moves", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await object(tool, "Title 1").getByText("Numbers").click();
	await page.keyboard.press("End");
	await page.keyboard.press("Control+Shift+BracketRight");
	await expectOrder(tool, "Box", "Circle", "Title 1");
	await page.keyboard.type("!");
	await expect(object(tool, "Title 1")).toContainText("Numbers!");
});

test("selects the object right-clicked and offers its order", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await object(tool, "Box").click({ button: "right", position: { x: 8, y: 8 } });
	const menu = tool.getByRole("menu", { name: "Object", exact: true });
	for (const name of ["Cut", "Copy", "Paste", "Bring to Front", "Send to Back"]) {
		const choice = menu.getByRole("menuitem", { name, exact: true });
		await expect(choice).toBeFocused();
		if (name !== "Send to Back") await page.keyboard.press("ArrowDown");
	}
	await page.keyboard.press("ArrowRight");
	const submenu = tool.getByRole("menu", { name: "Send to Back", exact: true });
	await submenu.getByRole("menuitem", { name: "Send Backward", exact: true }).click();
	await expect(menu).toHaveCount(0);
	await expect(editor(tool)).toBeFocused();
	await expectOrder(tool, "Box", "Title 1", "Circle");
});
