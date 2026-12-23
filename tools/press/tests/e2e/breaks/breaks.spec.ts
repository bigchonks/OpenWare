import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

/** Types two words with the cursor left between them. */
async function typeWords(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("onetwo");
	for (let count = 0; count < 3; count += 1) await page.keyboard.press("ArrowLeft");
}

test("breaks pages and columns from the keyboard and the Insert menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	await page.keyboard.press("ControlOrMeta+Enter");
	await expect(status(tool)).toHaveText("Page 2 of 2");
	await page.keyboard.press("ControlOrMeta+Shift+Enter");
	await expect(status(tool)).toHaveText("Page 3 of 3");
	await menu(tool, "Insert").click();
	await item(tool, "Page Break").click();
	await expect(pages(tool)).toBeFocused();
	await expect(status(tool)).toHaveText("Page 4 of 4");
	await page.keyboard.press("ControlOrMeta+z");
	await expect(status(tool)).toHaveText("Page 3 of 3");
});

test("starts sections from the Layout menu, which names its groups", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	const openBreaks = async () => {
		await menu(tool, "Layout").click();
		await item(tool, "Breaks").click();
	};
	await openBreaks();
	const sections = tool.getByRole("group", { name: "Section Breaks", exact: true });
	await expect(sections.getByRole("menuitem")).toHaveText([
		"Next Page",
		"Continuous",
		"Even Page",
		"Odd Page",
	]);
	await expectAccessible(page);
	await item(tool, "Odd Page").click();
	await expect(status(tool)).toHaveText("Page 3 of 3");
	await page.keyboard.press("Backspace");
	await expect(status(tool)).toHaveText("Page 1 of 1");
	await openBreaks();
	await item(tool, "Continuous").click();
	await expect(status(tool)).toHaveText("Page 1 of 1");
	await openBreaks();
	await item(tool, "Text Wrapping").click();
	await expect(pages(tool).getByText("two", { exact: true })).toBeVisible();
});

test("walks the groups of the Breaks menu with the arrow keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await menu(tool, "Layout").click();
	await page.keyboard.press("ArrowRight");
	await expect(item(tool, "Page")).toBeFocused();
	for (let count = 0; count < 3; count += 1) await page.keyboard.press("ArrowDown");
	await expect(item(tool, "Next Page")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(status(tool)).toHaveText("Page 2 of 2");
});

test("offers no break while viewing", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await tool.getByRole("combobox", { name: "Mode" }).selectOption("Viewing");
	await menu(tool, "Layout").click();
	await expect(item(tool, "Breaks")).toBeDisabled();
	await page.keyboard.press("Escape");
	await menu(tool, "Insert").click();
	await expect(item(tool, "Page Break")).toBeDisabled();
});
