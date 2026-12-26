import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const YELLOW = "rgb(255, 255, 0)";
const TURQUOISE = "rgb(0, 255, 255)";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const word = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const marks = (tool: FrameLocator) => tool.locator(".line-view__mark");

/** Types a word on each of three lines. */
async function typeWords(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	for (const text of ["Plan", "Year"]) {
		await page.keyboard.type(text);
		await page.keyboard.press("Enter");
	}
	await page.keyboard.type("Team");
}

test("highlights a selection from the toolbar, the keys and the menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	await word(tool, "Plan").dblclick();
	await button(tool, "Text Highlight Colour").click();
	await expect(marks(tool)).toHaveCSS("background-color", YELLOW);
	await button(tool, "Format").click();
	await item(tool, "Text").click();
	await item(tool, "Text Highlight Colour").click();
	await expect(item(tool, "Stop Highlighting")).toBeDisabled();
	await expectAccessible(page);
	await item(tool, "Turquoise").click();
	await expect(marks(tool)).toHaveCSS("background-color", TURQUOISE);
	await word(tool, "Year").dblclick();
	await page.keyboard.press("ControlOrMeta+Alt+h");
	await expect(marks(tool)).toHaveCount(2);
	await button(tool, "Choose Highlight Colour").click();
	await item(tool, "No Colour").click();
	await expect(marks(tool)).toHaveCount(1);
});

test("draws with the pen until it is put away", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const pen = button(tool, "Text Highlight Colour");
	await typeWords(page, tool);
	await pen.click();
	await expect(pen).toHaveAttribute("aria-pressed", "true");
	await expect(word(tool, "Plan")).toHaveCSS("cursor", /url\(/);
	const box = await word(tool, "Plan").boundingBox();
	if (box === null) throw new Error("The word is not shown");
	const middle = box.y + box.height / 2;
	await page.mouse.move(box.x + 1, middle);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, middle, { steps: 3 });
	await expect(marks(tool)).toHaveCount(0);
	await page.mouse.move(box.x + box.width + 4, middle, { steps: 3 });
	await page.mouse.up();
	await expect(marks(tool)).toHaveCount(1);
	await word(tool, "Year").dblclick();
	await expect(marks(tool)).toHaveCount(2);
	await page.keyboard.press("Escape");
	await expect(pen).toHaveAttribute("aria-pressed", "false");
	await word(tool, "Team").dblclick();
	await expect(marks(tool)).toHaveCount(2);
	await page.keyboard.press("ControlOrMeta+z");
	await expect(marks(tool)).toHaveCount(1);
	await expect(word(tool, "Plan")).toBeVisible();
});
