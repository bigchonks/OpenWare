import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const UPRIGHT = { width: 390, height: 664 };
const SIDEWAYS = { width: 750, height: 342 };

test.use({ viewport: UPRIGHT, hasTouch: true });

async function openFixture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByRole("textbox", { name: "Document" })).toContainText("Quarterly report");
}

/** How far the tool's page is wider than its window, in CSS pixels. */
async function overflow(tool: FrameLocator): Promise<number> {
	return await tool
		.locator("html")
		.evaluate((page) => page.scrollWidth - page.ownerDocument.documentElement.clientWidth);
}

test("gives the document most of a phone and keeps its menus behind Menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");
	const pages = tool.getByRole("textbox", { name: "Document" });
	const height = async () => (await pages.boundingBox())?.height ?? 0;

	await expect.poll(height).toBeGreaterThan(UPRIGHT.height / 2);
	expect(await overflow(tool)).toBeLessThanOrEqual(0);

	const format = tool.getByRole("button", { name: "Format", exact: true });
	await expect(format).toBeHidden();
	await tool.getByRole("button", { name: "Menu", exact: true }).tap();
	await format.tap();
	await tool.getByRole("menuitem", { name: "Paragraph", exact: true }).tap();
	await expect(tool.getByRole("dialog", { name: "Paragraph" })).toBeVisible();
	await expect(format).toBeHidden();
	await page.keyboard.press("Escape");

	await page.setViewportSize(SIDEWAYS);
	await expect(format).toBeHidden();
	await expect(tool.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
	expect(await overflow(tool)).toBeLessThanOrEqual(0);
});

test("closes the menus as an item changes what they hold", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");

	const view = tool.getByRole("button", { name: "View", exact: true });
	await tool.getByRole("button", { name: "Menu", exact: true }).tap();
	await view.tap();
	await tool.getByRole("menuitemradio", { name: "Web Layout", exact: true }).tap();

	await expect(view).toBeHidden();
	await expect(tool.getByRole("button", { name: "Web Layout", exact: true })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});

test("covers the tool with a pane until it is closed", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");

	await tool.getByRole("button", { name: "Styles Pane", exact: true }).tap();
	const pane = tool.getByRole("region", { name: "Styles" });
	await expect(pane).toBeVisible();
	expect((await pane.boundingBox())?.width).toBe(UPRIGHT.width);
	await pane.getByRole("button", { name: "Close", exact: true }).tap();
	await expect(pane).toBeHidden();
});

test("selects a word with two taps", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");
	const pages = tool.getByRole("textbox", { name: "Document" });
	const south = pages.getByText("South", { exact: true }).first();

	await south.tap();
	await south.tap();
	await page.keyboard.type("East");
	await expect(pages.getByText("East", { exact: true })).toBeVisible();
});
