import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const toggle = (tool: FrameLocator) =>
	tool.getByRole("button", { name: "Track Changes", exact: true });
const mode = (tool: FrameLocator) => tool.getByRole("combobox", { name: "Mode" });
const change = (tool: FrameLocator, name: string) =>
	pages(tool).getByRole("group", { name, exact: true });

test("tracks typing and deleting from the keyboard, and shows each change in the text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One two");
	await page.keyboard.press("Control+Shift+E");
	await expect(toggle(tool)).toHaveAttribute("aria-pressed", "true");
	await expect(mode(tool)).toHaveValue("Reviewing");
	await page.keyboard.press("Backspace");
	await page.keyboard.type("x");
	await page.keyboard.press("Enter");
	await expect(change(tool, "Deleted by Guest")).toBeVisible();
	await expect(change(tool, "Inserted by Guest")).toBeVisible();
	await expect(change(tool, "Paragraph mark changed by Guest")).toBeVisible();
	await expect(change(tool, "Tracked change by Guest")).toHaveCount(3);
	await expectAccessible(page);
	await page.keyboard.press("Control+Shift+E");
	await expect(toggle(tool)).toHaveAttribute("aria-pressed", "false");
	await expect(mode(tool)).toHaveValue("Editing");
});

test("switches Track Changes from the Review menu, the Mode box and the status bar", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	const everyone = tool.getByRole("menuitemcheckbox", { name: "For Everyone", exact: true });
	const openTracking = async () => {
		await tool.getByRole("button", { name: "Review", exact: true }).click();
		await tool.getByRole("menuitem", { name: "Tracking", exact: true }).click();
	};
	await openTracking();
	await expect(everyone).toHaveAttribute("aria-checked", "false");
	await everyone.click();
	await expect(toggle(tool)).toHaveAttribute("aria-pressed", "true");
	await openTracking();
	await expect(everyone).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await mode(tool).selectOption("Editing");
	await expect(toggle(tool)).toHaveAttribute("aria-pressed", "false");
	await toggle(tool).click();
	await expect(mode(tool)).toHaveValue("Reviewing");

	await toggle(tool).click({ button: "right" });
	const item = tool.getByRole("menuitemcheckbox", { name: "Track Changes", exact: true });
	await expect(item).toBeFocused();
	await expectAccessible(page);
	await item.click();
	await expect(item).toHaveCount(0);
	await expect(mode(tool)).toHaveValue("Editing");
	await expect(pages(tool)).toBeFocused();
});
