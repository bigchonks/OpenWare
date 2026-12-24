import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Spelling" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });

test("opens the Spelling pane from the keyboard, the menu and the status bar", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("F7");
	await expect(pane(tool).getByRole("status")).toHaveText("Spelling check is complete.");
	await expect(pane(tool)).toBeFocused();
	await expectAccessible(page);
	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toHaveCount(0);
	await expect(pages(tool)).toBeFocused();

	await button(tool, "Review").click();
	await tool.getByRole("menuitem", { name: "Spelling", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "Next Misspelling" })).toBeVisible();
	await tool.getByRole("menuitem", { name: "Check Spelling" }).click();
	await expect(pane(tool)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(pages(tool)).toBeFocused();
	await pane(tool).getByRole("button", { name: "Close" }).click();

	await button(tool, "Spelling").click();
	await expect(pane(tool)).toBeVisible();
});
