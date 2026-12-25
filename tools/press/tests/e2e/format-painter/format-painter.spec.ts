import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const word = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const painter = (tool: FrameLocator) => button(tool, "Format Painter");

/** Types four lines of a word each, and makes the first one bold and selected. */
async function typeWords(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	for (const text of ["Plan", "Year", "Budget"]) {
		await page.keyboard.type(text);
		await page.keyboard.press("Enter");
	}
	await page.keyboard.type("Team");
	await word(tool, "Plan").dblclick();
	await button(tool, "Bold").click();
	await expect(word(tool, "Plan")).toHaveCSS("font-weight", "700");
}

async function expectWeight(tool: FrameLocator, text: string, weight: string): Promise<void> {
	await expect(word(tool, text)).toHaveCSS("font-weight", weight);
}

test("paints one word that is clicked, with a brush for a pointer", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	await painter(tool).click();
	await expect(painter(tool)).toHaveAttribute("aria-pressed", "true");
	await expect(word(tool, "Year")).toHaveCSS("cursor", /url\(/);
	await expectAccessible(page);
	await word(tool, "Year").click();
	await expectWeight(tool, "Year", "700");
	await expect(painter(tool)).toHaveAttribute("aria-pressed", "false");
	await word(tool, "Team").click();
	await expectWeight(tool, "Team", "400");
});

test("paints a drag as one change", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	await painter(tool).click();
	const box = await word(tool, "Budget").boundingBox();
	if (box === null) throw new Error("The word is not shown");
	const middle = box.y + box.height / 2;
	await page.mouse.move(box.x + 1, middle);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, middle, { steps: 4 });
	await expect(painter(tool)).toHaveAttribute("aria-pressed", "true");
	await page.mouse.move(box.x + box.width + 4, middle, { steps: 4 });
	await page.mouse.up();
	await expect(painter(tool)).toHaveAttribute("aria-pressed", "false");
	await expectWeight(tool, "Budget", "700");
	await page.keyboard.press("ControlOrMeta+z");
	await expectWeight(tool, "Budget", "400");
	await expectWeight(tool, "Plan", "700");
});

test("a double-click keeps the painter on until Escape", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	await painter(tool).dblclick();
	await word(tool, "Year").click();
	await word(tool, "Budget").click();
	await expectWeight(tool, "Year", "700");
	await expectWeight(tool, "Budget", "700");
	await button(tool, "Format").click();
	const locked = tool.getByRole("menuitemcheckbox", { name: "Lock Format Painter", exact: true });
	await expect(locked).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await expect(painter(tool)).toHaveAttribute("aria-pressed", "true");
	await painter(tool).focus();
	await page.keyboard.press("Escape");
	await expect(painter(tool)).toHaveAttribute("aria-pressed", "false");
	await word(tool, "Team").click();
	await expectWeight(tool, "Team", "400");
});

test("copies and pastes formatting with the keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeWords(page, tool);
	await button(tool, "Format").click();
	const paste = tool.getByRole("menuitem", { name: "Paste Formatting", exact: true });
	await expect(paste).toBeDisabled();
	await page.keyboard.press("Escape");
	await pages(tool).focus();
	await page.keyboard.press("ControlOrMeta+Alt+c");
	await word(tool, "Year").dblclick();
	await page.keyboard.press("ControlOrMeta+Alt+v");
	await expectWeight(tool, "Year", "700");
});
