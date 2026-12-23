import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function openFixture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
}

test("selects words, paragraphs and stretches of text with the pointer", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	const pages = tool.getByRole("textbox", { name: "Document" });
	await expect(pages).toBeFocused();
	await openFixture(page, tool, "report.docx");

	await pages.getByText("South", { exact: true }).first().dblclick();
	await page.keyboard.type("East");
	await expect(pages.getByText("East", { exact: true })).toBeVisible();

	const sales = pages.getByText(/^Sales/).first();
	await sales.click({ clickCount: 3 });
	await page.keyboard.press("Delete");
	await expect(pages).not.toContainText("Sales grew");

	const from = await pages.getByText("Introduction", { exact: true }).boundingBox();
	const to = await pages.getByText("Background", { exact: true }).boundingBox();
	if (from === null || to === null) throw new Error("The headings are not shown");
	await page.mouse.move(from.x + 1, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width + 5, to.y + to.height / 2, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.type("Aim");
	await expect(pages.getByText("Aim", { exact: true })).toBeVisible();
	await expect(pages).not.toContainText("The quick");
});

test("extends the selection with the keys and Select All", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const pages = tool.getByRole("textbox", { name: "Document" });
	await expect(pages).toBeFocused();
	await page.keyboard.type("One two three");
	await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
	await page.keyboard.type("four");
	await expect(pages).toContainText("One two four");

	await tool.getByRole("button", { name: "Edit", exact: true }).press("Enter");
	await page.keyboard.press("End");
	await expect(tool.getByRole("menuitem", { name: "Select", exact: true })).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(tool.getByRole("menuitem", { name: "Select All", exact: true })).toBeFocused();
	await page.keyboard.press("ArrowLeft");
	await expect(tool.getByRole("menuitem", { name: "Select", exact: true })).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Enter");
	await expect(pages).toBeFocused();
	await page.keyboard.type("Five");
	await expect(pages).not.toContainText("four");
	await expect(pages).toContainText("Five");
});

test("selects a shape and deletes it", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const pages = tool.getByRole("textbox", { name: "Document" });
	await expect(pages).toBeFocused();
	await openFixture(page, tool, "shapes.docx");
	const shapes = pages.getByRole("group");
	await expect(shapes.first()).toBeVisible();
	const count = await shapes.count();
	await shapes.last().click({ position: { x: 3, y: 3 } });
	await page.keyboard.press("Delete");
	await expect(shapes).toHaveCount(count - 1);
	await page.keyboard.press("ControlOrMeta+z");
	await expect(shapes).toHaveCount(count);
});
