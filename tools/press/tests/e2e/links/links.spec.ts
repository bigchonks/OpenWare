import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialogOf = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });

async function openFixture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

test("links typed text to an address, edits the link and removes it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Link").click();
	const dialog = dialogOf(tool, "Insert Link");
	const ok = dialog.getByRole("button", { name: "OK" });
	const address = dialog.getByRole("textbox", { name: "Address", exact: true });
	const text = dialog.getByRole("textbox", { name: "Text to display" });
	await expect(address).toBeFocused();
	await expect(ok).toBeDisabled();
	await address.fill("javascript:alert(1)");
	await expect(text).toHaveValue("javascript:alert(1)");
	await ok.click();
	await expect(tool.getByRole("alert")).toHaveText(
		"Press opens only web pages and e-mail addresses.",
	);
	await expectAccessible(page);
	await address.fill("example.com");
	await text.fill("Notes");
	await dialog.getByRole("button", { name: "ScreenTip" }).click();
	const tip = dialogOf(tool, "Set Hyperlink ScreenTip");
	await expectAccessible(page);
	await tip.getByRole("textbox", { name: "ScreenTip text" }).fill("Read this");
	await page.keyboard.press("Enter");
	await expect(tip).toBeHidden();
	await expect(dialog).toBeVisible();
	await ok.click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expect(pages(tool).getByText("Notes", { exact: true })).toBeVisible();
	await expect(tool.getByTitle("Read this")).toBeVisible();

	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("ControlOrMeta+k");
	const edit = dialogOf(tool, "Edit Link");
	await expect(edit.getByRole("textbox", { name: "Address", exact: true })).toHaveValue(
		"http://example.com",
	);
	await expect(edit.getByRole("textbox", { name: "Text to display" })).toHaveValue("Notes");
	await edit.getByRole("button", { name: "Remove Link" }).click();
	await expect(edit).toBeHidden();
	await expect(tool.getByTitle("Read this")).toHaveCount(0);
	await expect(pages(tool).getByText("Notes", { exact: true })).toBeVisible();
});

test("links to a heading and follows the link with Ctrl and a click", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "long.docx");
	await page.keyboard.press("ControlOrMeta+k");
	const dialog = dialogOf(tool, "Insert Link");
	await dialog.getByRole("tab", { name: "Existing File or Web Page" }).click();
	await page.keyboard.press("ArrowRight");
	await expect(dialog.getByRole("tab", { name: "Place in This Document" })).toBeFocused();
	const places = dialog.getByRole("listbox", { name: "Select a place in this document" });
	await places.focus();
	await page.keyboard.press("Home");
	await page.keyboard.press("ArrowDown");
	await expect(places.getByRole("option", { name: "Chapter 1" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await places.getByRole("option", { name: "Chapter 4" }).click();
	await expectAccessible(page);
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();

	const link = tool.getByTitle("#_Chapter_4");
	await link.click({ modifiers: ["ControlOrMeta"] });
	await expect(tool.getByRole("status")).toHaveText("Page 4 of 5");
	await page.keyboard.type("See ");
	await expect(pages(tool).getByText("See Chapter 4")).toBeVisible();
});

test("tells when the browser opens no tab for an address", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+k");
	const dialog = dialogOf(tool, "Insert Link");
	await dialog.getByRole("tab", { name: "E-mail Address" }).click();
	await dialog.getByRole("textbox", { name: "E-mail address" }).fill("ana@example.com");
	await dialog.getByRole("textbox", { name: "Subject" }).fill("Hello there");
	await expectAccessible(page);
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("Alt+Shift+F9");
	await expect(tool.getByRole("alert")).toContainText(
		"mailto:ana@example.com?subject=Hello%20there",
	);
});

test("copies links and pastes one to a location as a link", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Alpha");
	await page.keyboard.press("Enter");
	await pages(tool).getByText("Alpha", { exact: true }).click({ button: "right" });
	await expect(item(tool, "Edit Link")).toHaveCount(0);
	await item(tool, "Copy Link to Location").click();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("ControlOrMeta+v");
	const link = tool.getByTitle(/^#_Link\d{9}$/);
	await expect(link).toBeVisible();
	await expect(pages(tool).getByText("Alpha", { exact: true })).toHaveCount(2);

	await link.click({ button: "right" });
	await expect(item(tool, "Open Link")).toBeVisible();
	await expect(item(tool, "Edit Link")).toBeVisible();
	await expectAccessible(page);
	await item(tool, "Copy Link").click();
	await link.click({ button: "right" });
	await item(tool, "Remove Link").click();
	await expect(link).toHaveCount(0);
});

test("links a picture", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "picture.docx");
	const picture = pages(tool).getByRole("group").first();
	await picture.click();
	await page.keyboard.press("ControlOrMeta+k");
	const dialog = dialogOf(tool, "Insert Link");
	const text = dialog.getByRole("textbox", { name: "Text to display" });
	await expect(text).toBeDisabled();
	await expect(text).toHaveValue("Selection in Document");
	await dialog.getByRole("textbox", { name: "Address", exact: true }).fill("example.com");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(picture).toHaveAttribute("title", "http://example.com");
	await picture.click({ button: "right" });
	await item(tool, "Remove Link").click();
	await expect(picture).not.toHaveAttribute("title");
});
