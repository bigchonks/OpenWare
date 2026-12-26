import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Drop Cap", exact: true });
/** The letter as a piece of text of its own. */
const letter = (tool: FrameLocator) => pages(tool).getByText("T", { exact: true }).first();

async function openFox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", "fox.docx"));
	await expect(tool.getByText("fox.docx", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("End");
	await page.keyboard.type(" It runs on through the wood and over the hill.".repeat(6));
}

async function openSubmenu(tool: FrameLocator): Promise<void> {
	await menu(tool, "Insert").click();
	await item(tool, "Drop Cap").click();
}

test("drops the first letter from the Insert menu and takes it back", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openSubmenuDisabled(page, tool);
	await openFox(page, tool);
	await openSubmenu(tool);
	await expect(choice(tool, "None")).toBeChecked();
	await choice(tool, "Dropped").click();
	await expect(letter(tool)).toBeVisible();
	const box = await letter(tool).boundingBox();
	expect(box?.height).toBeGreaterThan(50);
	await expectAccessible(page);

	await openSubmenu(tool);
	await expect(choice(tool, "Dropped")).toBeChecked();
	await choice(tool, "In margin").click();
	await expect
		.poll(async () => (await letter(tool).boundingBox())?.x)
		.toBeLessThan((box?.x ?? 0) - 20);
	await openSubmenu(tool);
	await choice(tool, "None").click();
	await expect(letter(tool)).toBeHidden();
});

async function openSubmenuDisabled(page: Page, tool: FrameLocator): Promise<void> {
	await menu(tool, "Insert").click();
	await expect(item(tool, "Drop Cap")).toBeDisabled();
	await page.keyboard.press("Escape");
}

test("sets a drop cap in its dialog, which a right-click on it opens too", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFox(page, tool);
	await openSubmenu(tool);
	await item(tool, "Drop Cap Options").click();
	const lines = dialog(tool).getByRole("spinbutton", { name: "Lines to drop" });
	const distance = dialog(tool).getByRole("spinbutton", { name: "Distance from text" });
	const font = dialog(tool).getByRole("combobox", { name: "Font" });
	await expect(dialog(tool).getByRole("radio", { name: "None" })).toBeChecked();
	await expect(font).toBeDisabled();
	await expect(lines).toBeDisabled();
	await dialog(tool).getByRole("radio", { name: "Dropped" }).check();
	await expect(font).toHaveValue("+Body");
	await expect(lines).toHaveValue("3");
	await expect(distance).toHaveValue("0");
	await expectAccessible(page);
	await lines.fill("11");
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"Lines to drop must be between 1 and 10.",
	);
	await lines.fill("4");
	await distance.fill("0.5");
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();

	// The foot of the letter is beside the lines below the first.
	const { width = 0, height = 0 } = (await letter(tool).boundingBox()) ?? {};
	await letter(tool).click({ button: "right", position: { x: width / 2, y: height * 0.7 } });
	await expect(item(tool, "Copy Link to Location")).toBeVisible();
	await expect(item(tool, "Borders and Shading")).toBeVisible();
	await item(tool, "Drop Cap").click();
	await expect(dialog(tool).getByRole("radio", { name: "Dropped" })).toBeChecked();
	await expect(lines).toHaveValue("4");
	await expect(distance).toHaveValue("0.5");
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();

	// The toolbar has room for the whole of the letter's size.
	const size = tool.getByRole("combobox", { name: "Font Size" });
	await expect(size).toHaveValue(/^\d\d\.5$/);
	expect(await size.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
});
