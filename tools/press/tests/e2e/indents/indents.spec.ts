import { expect, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const marker = (tool: FrameLocator, name: string) =>
	tool.getByRole("slider", { name, exact: true });
const leftOf = async (tool: FrameLocator, text: string) =>
	(await pages(tool).getByText(text, { exact: true }).boundingBox())?.x ?? 0;

async function typeWord(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await expect(pages(tool)).toContainText("Plan");
}

async function showRuler(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemcheckbox", { name: "Ruler", exact: true }).click();
	await expect(tool.getByRole("region", { name: "Horizontal ruler" })).toBeVisible();
}

/** How far the text has moved from `start`, in whole points at full size. */
const movedBy = async (tool: FrameLocator, start: number) =>
	Math.round(((await leftOf(tool, "Plan")) - start) * 0.75);

test("indents from the toolbar, the menu and the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWord(page, tool);
	const start = await leftOf(tool, "Plan");
	const toolbar = tool.getByRole("toolbar", { name: "Paragraph", exact: true });

	await toolbar.getByRole("button", { name: "Increase Indent", exact: true }).click();
	await expect.poll(() => movedBy(tool, start)).toBe(36);
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await item(tool, "Indents").click();
	await item(tool, "Increase Indent").click();
	await expect.poll(() => movedBy(tool, start)).toBe(72);
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Shift+M");
	await toolbar.getByRole("button", { name: "Decrease Indent", exact: true }).click();
	await expect.poll(() => movedBy(tool, start)).toBe(0);
});

test("the ruler's markers move with the arrow keys and by dragging", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWord(page, tool);
	const start = await leftOf(tool, "Plan");
	await expect(marker(tool, "Left Indent")).toHaveCount(0);
	await showRuler(tool);

	await marker(tool, "First Line Indent").press("ArrowRight");
	await expect(marker(tool, "First Line Indent")).toHaveAttribute("aria-valuetext", "0.25 cm");
	await expect.poll(() => movedBy(tool, start)).toBe(7);

	const box = await marker(tool, "Left Indent").boundingBox();
	if (box === null) throw new Error("The marker is not drawn");
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 96, y, { steps: 4 });
	await expect(marker(tool, "Hanging Indent")).toHaveAttribute("aria-valuetext", "2.50 cm");
	await expect.poll(() => movedBy(tool, start)).toBe(7);
	await page.mouse.up();
	await expect.poll(() => movedBy(tool, start)).toBe(78);
	await expect(marker(tool, "First Line Indent")).toHaveAttribute("aria-valuetext", "2.75 cm");

	await marker(tool, "Right Indent").press("ArrowLeft");
	await expect(marker(tool, "Right Indent")).toHaveAttribute("aria-valuetext", "0.25 cm");
});
