import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator) =>
	tool
		.getByRole("toolbar", { name: "Paragraph", exact: true })
		.getByRole("button", { name: "Show Formatting Marks", exact: true });

test("shows and hides the marks from the keyboard, the toolbar and the Format menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One two");
	await page.keyboard.press("Shift+Enter");
	await page.keyboard.type("Three");
	const mark = (symbol: string) => pages(tool).getByText(symbol, { exact: true });
	await expect(button(tool)).toHaveAttribute("aria-pressed", "false");
	expect(await pages(tool).textContent()).not.toContain("\v");
	await expect(mark("¶")).toHaveCount(0);

	await page.keyboard.press("ControlOrMeta+Shift+Digit8");
	await expect(button(tool)).toHaveAttribute("aria-pressed", "true");
	for (const symbol of ["·", "↵", "¶"]) await expect(mark(symbol)).toHaveCount(1);
	const text = await pages(tool).getByText("Three", { exact: true }).boundingBox();
	const end = await mark("¶").boundingBox();
	expect(end?.x).toBeGreaterThanOrEqual((text?.x ?? 0) + (text?.width ?? 0) - 1);

	await expectAccessible(page);

	await button(tool).click();
	await expect(mark("¶")).toHaveCount(0);

	const item = tool.getByRole("menuitemcheckbox", { name: "Show Formatting Marks", exact: true });
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await expect(item).toHaveAttribute("aria-checked", "false");
	await item.click();
	await expect(pages(tool)).toBeFocused();
	await expect(mark("¶")).toHaveCount(1);
	await page.keyboard.type("!");
	await expect(pages(tool).getByText("Three!", { exact: true })).toBeVisible();
});
