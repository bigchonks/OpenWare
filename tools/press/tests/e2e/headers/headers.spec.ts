import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const sheet = (tool: FrameLocator, page: number) => tool.locator(`[data-page="${page - 1}"]`);
const region = (tool: FrameLocator, name: string) =>
	pages(tool).getByRole("group", { name, exact: true });

async function openFile(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
}

/** A point in the header or the footer of a page as it is drawn. */
async function pointIn(page: Locator, side: "header" | "footer") {
	await page.scrollIntoViewIfNeeded();
	const box = await page.boundingBox();
	const { width = 0, height = 0 } = box ?? {};
	return { x: width / 2, y: side === "header" ? height * 0.055 : height * 0.945 };
}

test("inserts a header from the gallery, types over its prompt and closes it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await menu(tool, "Insert").click();
	await item(tool, "Header").click();
	const gallery = tool.getByRole("menu", { name: "Header", exact: true });
	await expect(gallery.getByRole("menuitem")).toHaveText([
		"Blank",
		"Blank (Three Columns)",
		"Rule",
		"Band",
		"Dateline",
		"Byline",
		"Centre Title",
		"Corner Number",
		"Edit Header",
		"Remove Header",
	]);
	await expectAccessible(page);
	await item(tool, "Blank").click();
	await expect(region(tool, "Header")).toContainText("[Type here]");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Ours");
	await expect(region(tool, "Header")).toContainText("Ours");
	await expect(pages(tool)).not.toContainText("[Type here]");
	await expectAccessible(page);
	await page.keyboard.press("Alt+Shift+C");
	await expect(region(tool, "Header")).toHaveCount(0);
	await expect(menu(tool, "Header & Footer")).toHaveCount(0);
	await page.keyboard.type("Body");
	await expect(pages(tool)).toContainText("Body");
	await expect(pages(tool)).toContainText("Ours");
});

test("edits the footer of a page that is double-clicked, on every page", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFile(page, tool, "long.docx");
	const third = sheet(tool, 3);
	await third.dblclick({ position: await pointIn(third, "footer") });
	await expect(third.getByRole("group", { name: "Footer", exact: true })).toBeVisible();
	await expect(status(tool)).toHaveText("Page 3 of 5");
	await page.keyboard.type("Internal");
	await expect(third).toContainText("Internal");
	await expectAccessible(page);
	await third.dblclick({ position: { x: 200, y: 300 } });
	await expect(region(tool, "Footer")).toHaveCount(0);
	await expect(status(tool)).toHaveText("Page 1 of 5");
	await sheet(tool, 5).scrollIntoViewIfNeeded();
	await expect(sheet(tool, 5)).toContainText("Internal");
});

test("moves between the headers and footers of sections with the menu", async ({ openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await menu(tool, "Layout").click();
	await item(tool, "Breaks").click();
	await item(tool, "Next Page").click();
	await expect(status(tool)).toHaveText("Page 2 of 2");
	const choose = async (name: string) => {
		await menu(tool, "Header & Footer").click();
		await item(tool, name).click();
	};
	await menu(tool, "Insert").click();
	await item(tool, "Header").click();
	await item(tool, "Edit Header").click();
	await expect(region(tool, "Header - Section 2 - Same as Previous")).toBeVisible();
	await menu(tool, "Header & Footer").click();
	await expect(item(tool, "Go to Header")).toBeDisabled();
	await expect(item(tool, "Next")).toBeDisabled();
	await item(tool, "Go to Footer").click();
	await expect(region(tool, "Footer - Section 2 - Same as Previous")).toBeVisible();
	await choose("Previous");
	await expect(region(tool, "Footer - Section 1")).toBeVisible();
	await choose("Next");
	await expect(status(tool)).toHaveText("Page 2 of 2");
	await choose("Close Header and Footer");
	await expect(menu(tool, "Header & Footer")).toHaveCount(0);
	await expect(pages(tool)).toBeFocused();
});

test("offers to edit the header or footer that is right-clicked", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, "long.docx");
	const second = sheet(tool, 2);
	await second.click({ button: "right", position: await pointIn(second, "header") });
	const items = tool.getByRole("menu", { name: "Text", exact: true }).getByRole("menuitem");
	await expect(items).toHaveText(["Edit Header"]);
	await items.click();
	await expect(second.getByRole("group", { name: "Header", exact: true })).toBeVisible();
	await expect(status(tool)).toHaveText("Page 2 of 5");
	await second.click({ button: "right", position: await pointIn(second, "header") });
	await expect(item(tool, "Paste")).toBeVisible();
	await expect(item(tool, "Edit Header")).toHaveCount(0);
});

test("changes no header while viewing", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await tool.getByRole("combobox", { name: "Mode" }).selectOption("Viewing");
	await menu(tool, "Insert").click();
	await item(tool, "Footer").click();
	await expect(item(tool, "Rule")).toBeDisabled();
	await expect(item(tool, "Remove Footer")).toBeDisabled();
	await item(tool, "Edit Footer").click();
	await expect(region(tool, "Footer")).toBeVisible();
	await page.keyboard.type("Nothing");
	await expect(pages(tool)).not.toContainText("Nothing");
});
