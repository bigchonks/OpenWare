import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Print", exact: true });
const preview = (tool: FrameLocator) => dialog(tool).getByRole("region", { name: "Preview" });
const setting = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });

async function open(page: Page, tool: FrameLocator, file: string, text: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("press", file));
	await expect(tool.getByRole("textbox", { name: "Document" })).toContainText(text);
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Print", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

test("shows the sheets as they print, which follow the settings", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await open(page, tool, "long.docx", "Chapter 1");
	await openDialog(tool);
	const sheet = (name: string) => preview(tool).getByRole("img", { name, exact: true });
	await expect(sheet("Page 1 of 5")).toBeVisible();
	await expect(preview(tool).getByRole("button", { name: "Previous Page" })).toBeDisabled();
	await preview(tool).getByRole("button", { name: "Next Page" }).click();
	await expect(sheet("Page 2 of 5")).toContainText("Chapter2");

	await setting(tool, "Odd or even pages").selectOption("Only Even Pages");
	await expect(sheet("Page 2 of 2")).toContainText("Chapter4");
	await setting(tool, "Odd or even pages").selectOption("All Pages in Range");
	await setting(tool, "Pages per sheet").selectOption("2");
	await expect(sheet("Page 2 of 3")).toContainText("Chapter4");
	const box = await sheet("Page 2 of 3").boundingBox();
	expect(box?.width).toBeGreaterThan(box?.height ?? 0);

	await expect(setting(tool, "Pages to print").locator("option:checked")).toHaveText("All Pages");
	await dialog(tool).getByRole("textbox", { name: "Page numbers" }).fill("3");
	await expect(setting(tool, "Pages to print").locator("option:checked")).toHaveText(
		"Custom Pages",
	);
	await expect(sheet("Page 1 of 1")).toContainText("Chapter3");
	await expect(dialog(tool).getByRole("checkbox", { name: "Print markup" })).toBeDisabled();
	await expectAccessible(page);
});

test("stays open on a problem with the pages, and closes without printing", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await open(page, tool, "long.docx", "Chapter 1");
	await page.keyboard.press("Control+F2");
	await expect(
		setting(tool, "Pages to print").locator("option", { hasText: "Selection" }),
	).toHaveAttribute("disabled");
	await dialog(tool).getByRole("textbox", { name: "Page numbers" }).fill("9");
	await expect(preview(tool)).toContainText("No pages to print");
	await dialog(tool).getByRole("button", { name: "Print", exact: true }).click();
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"Type page numbers from 1 to 5, such as 1, 3 or 5-12.",
	);
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});

test("prints from the keyboard while the document cannot be changed", async ({
	page,
	openTool,
}) => {
	// As in a browser without a PDF viewer, whose own dialog would stop the test.
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "pdfViewerEnabled", { value: false });
		window.print = () => document.body.setAttribute("data-printed", "");
	});
	const tool = await openTool("press");
	await open(page, tool, "review.docx", "quick");
	await tool.getByRole("combobox", { name: "Mode" }).selectOption("Viewing");
	await tool.getByRole("textbox", { name: "Document" }).focus();
	await page.keyboard.press("ControlOrMeta+p");
	const markup = dialog(tool).getByRole("checkbox", { name: "Print markup" });
	await expect(markup).toBeChecked();
	await expect(preview(tool).getByRole("img")).toContainText("lazy");
	await markup.uncheck();
	await expect(preview(tool).getByRole("img")).not.toContainText("lazy");
	await dialog(tool).getByRole("button", { name: "Print", exact: true }).click();
	await expect(dialog(tool)).toBeHidden();
	// Drawing the pages for such a browser takes a while.
	await expect(page.locator("body[data-printed]")).toBeAttached({ timeout: 20_000 });
});
