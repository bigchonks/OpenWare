import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool
		.getByRole("toolbar", { name: "Paragraph", exact: true })
		.getByRole("button", { name, exact: true });
const bullet = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const dialogOf = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });

async function openDefine(tool: FrameLocator) {
	await button(tool, "Choose Bullet").click();
	await tool.getByRole("menuitem", { name: "Define New Bullet", exact: true }).click();
	const dialog = dialogOf(tool, "Define New Bullet");
	await expect(dialog).toBeVisible();
	return dialog;
}

async function choosePicture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await dialogOf(tool, "Define New Bullet").getByRole("button", { name: "Picture" }).click();
	await (await chooser).setFiles(fixtureFile("press", name));
}

test("gives a paragraph bullets from the toolbar and its library", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Milk");
	await button(tool, "Bullets").click();
	await expect(button(tool, "Bullets")).toHaveAttribute("aria-pressed", "true");
	await expect(pages(tool)).toBeFocused();
	await expect(pages(tool).getByText("•", { exact: true })).toBeVisible();
	await page.keyboard.press("Enter");
	await page.keyboard.type("Eggs");
	await expect(pages(tool).getByText("•", { exact: true })).toHaveCount(2);

	await button(tool, "Choose Bullet").click();
	await expect(bullet(tool, "Filled Round Bullets")).toHaveAttribute("aria-checked", "true");
	await expectAccessible(page);
	await bullet(tool, "Tick Bullets").click();
	await expect(pages(tool).getByText("✓", { exact: true })).toHaveCount(2);

	await button(tool, "Bullets").click();
	await expect(pages(tool).getByText("✓", { exact: true })).toHaveCount(0);
	await expect(button(tool, "Bullets")).toHaveAttribute("aria-pressed", "false");
});

test("opens the bullets from the Format menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Bullets", exact: true }).click();
	await expect(bullet(tool, "None")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowDown");
	await expect(bullet(tool, "Hollow Round Bullets")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(pages(tool).getByText("o", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
});

test("defines a bullet of a symbol", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Next");
	const dialog = await openDefine(tool);
	await expect(dialog.getByRole("combobox", { name: "Alignment" })).toHaveValue("Left");
	await dialog.getByRole("button", { name: "Symbol" }).click();
	const symbols = dialogOf(tool, "Symbol");
	await symbols.getByRole("combobox", { name: "Font" }).selectOption("STIX Two Math");
	const subset = symbols.getByRole("combobox", { name: "Subset" });
	await expect(subset).toHaveValue("General Punctuation");
	await subset.selectOption("Arrows");
	await symbols.getByRole("option", { name: "→", exact: true }).click();
	await expect(symbols.getByRole("textbox", { name: "Character code" })).toHaveValue("2192");
	await expectAccessible(page);
	await symbols.getByRole("button", { name: "OK" }).click();
	await expect(symbols).toBeHidden();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool).getByText("→", { exact: true })).toBeVisible();

	await button(tool, "Choose Bullet").click();
	await expect(bullet(tool, "Bullet →")).toHaveAttribute("aria-checked", "true");
});

test("gives a bullet a font of its own", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Next");
	const dialog = await openDefine(tool);
	await dialog.getByRole("button", { name: "Font" }).click();
	const font = dialogOf(tool, "Font");
	await font.getByRole("combobox", { name: "Font colour" }).selectOption("Red");
	await expectAccessible(page);
	await page.keyboard.press("Escape");
	await expect(font).toBeHidden();
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: "Font" }).click();
	await font.getByRole("combobox", { name: "Font colour" }).selectOption("Red");
	await font.getByRole("button", { name: "OK" }).click();
	await expectAccessible(page);
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	const label = pages(tool).getByText("•", { exact: true });
	await expect(label).toHaveCSS("color", "rgb(255, 0, 0)");
});

test("defines a picture bullet, and tells of a file that is no picture", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Photo");
	const dialog = await openDefine(tool);
	await choosePicture(page, tool, "notes.txt");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(tool.getByRole("alert")).toHaveText(
		"Press cannot open notes.txt. It is not a picture or is damaged.",
	);
	await choosePicture(page, tool, "logo.svg");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	const picture = pages(tool).locator("img");
	await expect(picture).toBeVisible();
	const width = () => picture.evaluate((image: HTMLImageElement) => image.naturalWidth);
	await expect.poll(width).toBeGreaterThan(0);
	await expect(pages(tool)).toBeFocused();
});
