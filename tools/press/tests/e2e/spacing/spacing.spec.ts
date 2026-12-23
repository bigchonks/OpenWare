import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator) =>
	tool
		.getByRole("toolbar", { name: "Paragraph", exact: true })
		.getByRole("button", { name: "Line and Paragraph Spacing", exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

test("spaces the lines from the toolbar and the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One");
	await page.keyboard.press("Shift+Enter");
	await page.keyboard.type("Two");
	const topOf = async (text: string) =>
		(await pages(tool).getByText(text, { exact: true }).boundingBox())?.y ?? 0;
	const lineHeight = async () => (await topOf("Two")) - (await topOf("One"));
	const start = await lineHeight();

	await button(tool).click();
	await choice(tool, "2.0").click();
	await expect(pages(tool)).toBeFocused();
	await expect.poll(lineHeight).toBeGreaterThan(start * 1.5);

	await page.keyboard.press("ControlOrMeta+1");
	await expect.poll(lineHeight).toBeLessThan(start);
	await page.keyboard.press("ControlOrMeta+5");
	await button(tool).click();
	await expect(choice(tool, "1.5")).toHaveAttribute("aria-checked", "true");
	await expect(choice(tool, "1.0")).toHaveAttribute("aria-checked", "false");
	await page.keyboard.press("Escape");
	await expect(button(tool)).toBeFocused();
});

test("adds and removes the space around a paragraph from the Format menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	const openMenu = async () => {
		await tool.getByRole("button", { name: "Format", exact: true }).click();
		await item(tool, "Spacing").click();
	};
	await openMenu();
	await item(tool, "Add Space Before Paragraph").click();
	await openMenu();
	await item(tool, "Remove Space After Paragraph").click();
	await openMenu();
	await expect(item(tool, "Remove Space Before Paragraph")).toBeVisible();
	await expect(item(tool, "Add Space After Paragraph")).toBeVisible();
});
