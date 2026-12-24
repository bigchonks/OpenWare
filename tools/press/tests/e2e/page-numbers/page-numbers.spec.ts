import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const gallery = (tool: FrameLocator, name: string) => tool.getByRole("menu", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const sheet = (tool: FrameLocator, page: number) => tool.locator(`[data-page="${page - 1}"]`);

async function openFile(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
}

/** Opens one of the submenus of Insert > Page Number. */
async function openGallery(tool: FrameLocator, name: string): Promise<void> {
	await menu(tool, "Insert").click();
	await item(tool, "Page Number").click();
	await item(tool, name).click();
}

test("numbers every page from the gallery and removes the numbers", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, "long.docx");
	await openGallery(tool, "Bottom of Page");
	await expect(gallery(tool, "Bottom of Page").getByRole("menuitem")).toHaveText([
		"Number Left",
		"Number Centre",
		"Number Right",
		"Page X of Y",
		"Bold X of Y",
		"Accent Line",
		"Accent Tile",
	]);
	await expect(item(tool, "Accent Tile")).toBeInViewport({ ratio: 1 });
	await expectAccessible(page);
	await gallery(tool, "Bottom of Page")
		.getByRole("menuitem", { name: "Page X of Y", exact: true })
		.click();
	await expect(pages(tool)).toBeFocused();
	await sheet(tool, 3).scrollIntoViewIfNeeded();
	await expect(sheet(tool, 3)).toContainText("Page 3 of 5");
	await menu(tool, "Insert").click();
	await item(tool, "Page Number").click();
	await item(tool, "Remove Page Numbers").click();
	await expect(sheet(tool, 3)).not.toContainText("Page 3 of 5");
});

test("puts a number in the margin of the page", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, "long.docx");
	await openGallery(tool, "Page Margins");
	await item(tool, "Side Right").click();
	const second = sheet(tool, 2);
	await second.scrollIntoViewIfNeeded();
	const number = second.getByText("2", { exact: true });
	await expect(number).toBeVisible();
	const [around, box] = [await second.boundingBox(), await number.boundingBox()];
	expect(((box?.x ?? 0) - (around?.x ?? 0)) / (around?.width ?? 1)).toBeGreaterThan(0.88);
	await expectAccessible(page);
});

test("inserts the page, the date and the time with their keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Page ");
	await page.keyboard.press("Alt+Shift+P");
	await page.keyboard.type(" on ");
	await page.keyboard.press("Alt+Shift+D");
	await page.keyboard.type(" at ");
	await page.keyboard.press("Alt+Shift+T");
	await expect(pages(tool)).toContainText(/Page 1 on \d+\/\d+\/\d{4} at \d+:\d\d/);
});

test("offers no page number while a footnote is edited", async ({ openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await menu(tool, "References").click();
	await item(tool, "Footnotes").click();
	await item(tool, "Insert Footnote").click();
	await menu(tool, "Insert").click();
	await expect(item(tool, "Page Number")).toBeDisabled();
});
