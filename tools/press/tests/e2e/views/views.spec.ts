import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const status = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const reader = (tool: FrameLocator) => tool.getByRole("region", { name: "Read Mode", exact: true });
const readerButton = (tool: FrameLocator, name: string) =>
	reader(tool).getByRole("button", { name, exact: true });

async function chooseView(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemradio", { name, exact: true }).click();
}

async function typeParagraphs(page: Page, count: number): Promise<void> {
	for (let number = 1; number <= count; number += 1) {
		await page.keyboard.insertText(`Paragraph ${number} of the text.`);
		await page.keyboard.press("Enter");
	}
}

test("switches between the views from the menu, the status bar and the keyboard", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One");
	await page.keyboard.press("Control+Enter");
	await page.keyboard.type("Two");
	await expect(pages(tool).locator("[data-page]")).toHaveCount(2);
	await expect(status(tool, "Print Layout")).toHaveAttribute("aria-pressed", "true");

	await status(tool, "Web Layout").click();
	await expect(pages(tool).locator("[data-page]")).toHaveCount(1);
	await expect(status(tool, "Web Layout")).toHaveAttribute("aria-pressed", "true");
	await expect(status(tool, "Print Layout")).toHaveAttribute("aria-pressed", "false");
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "Page Number", exact: true })).toBeDisabled();
	await page.keyboard.press("Escape");
	await expectAccessible(page);

	await chooseView(tool, "Draft");
	await expect(pages(tool)).toBeFocused();
	await expect(pages(tool).getByText("Page Break", { exact: true })).toBeVisible();
	await page.keyboard.type("!");
	await expect(pages(tool).getByText("Two!", { exact: true })).toBeVisible();
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await expect(tool.getByRole("menuitemradio")).toHaveText([
		/^Read Mode/,
		/^Print Layout/,
		/^Web Layout/,
		/^Draft/,
	]);
	const draft = tool.getByRole("menuitemradio", { name: "Draft", exact: true });
	await expect(draft).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await expectAccessible(page);

	await pages(tool).focus();
	await page.keyboard.press("Control+Alt+P");
	await expect(pages(tool).locator("[data-page]")).toHaveCount(2);
	await page.keyboard.press("Control+Alt+N");
	await expect(pages(tool).locator("[data-page]")).toHaveCount(1);
});

test("draws a long text in Web Layout as it is scrolled to", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await typeParagraphs(page, 120);
	await status(tool, "Web Layout").click();
	const text = (number: number) =>
		pages(tool).getByText(`Paragraph ${number} of the text.`, { exact: true });
	await expect(text(120)).toBeInViewport();
	await expect(text(1)).toHaveCount(0);
	await page.keyboard.press("Control+Home");
	await expect(text(1)).toBeInViewport();
	await expect(text(120)).toHaveCount(0);
	await text(3).click();
	await page.keyboard.press("End");
	await page.keyboard.type("!");
	await expect(pages(tool).getByText("Paragraph 3 of the text.!", { exact: true })).toBeVisible();
});

test("reads screen by screen and goes back to the view before", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await typeParagraphs(page, 60);
	await page.keyboard.press("Control+Home");
	await status(tool, "Web Layout").click();
	await chooseView(tool, "Read Mode");
	await expect(reader(tool)).toBeVisible();
	await expect(tool.getByRole("button", { name: "File", exact: true })).toHaveCount(0);
	await expect(status(tool, "Read Mode")).toHaveAttribute("aria-pressed", "true");
	await expect(pages(tool)).toBeFocused();
	await expect(readerButton(tool, "Previous Screen")).toBeDisabled();
	await expectAccessible(page);

	const screen = (number: number) => reader(tool).getByText(new RegExp(`^Screen ${number} of`));
	await expect(screen(1)).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(screen(2)).toBeVisible();
	await page.keyboard.press("PageUp");
	await expect(screen(1)).toBeVisible();
	await page.keyboard.type("x");
	await expect(pages(tool).getByText("Paragraph 1 of the text.", { exact: true })).toBeVisible();
	const next = readerButton(tool, "Next Screen");
	while (await next.isEnabled()) await next.click();
	await expect(reader(tool).getByText("End of document", { exact: true })).toBeVisible();

	for (const [menu, item] of [
		["Column Width", "Wide"],
		["Page Colour", "Sepia"],
		["Page Colour", "Inverse"],
		["Layout", "Paper"],
	] as const) {
		await readerButton(tool, "View").click();
		await tool.getByRole("menuitem", { name: menu, exact: true }).click();
		await tool.getByRole("menuitemradio", { name: item, exact: true }).click();
		await expect(pages(tool)).toBeFocused();
		await expectAccessible(page);
	}

	await readerButton(tool, "View").click();
	await page.keyboard.press("Escape");
	await expect(reader(tool)).toBeVisible();
	await pages(tool).focus();
	await page.keyboard.press("Escape");
	await expect(reader(tool)).toHaveCount(0);
	await expect(status(tool, "Web Layout")).toHaveAttribute("aria-pressed", "true");
	await expect(pages(tool)).toBeFocused();

	await status(tool, "Read Mode").click();
	await readerButton(tool, "Close").click();
	await expect(reader(tool)).toHaveCount(0);
});
