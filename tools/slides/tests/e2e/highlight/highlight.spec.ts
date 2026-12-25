import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const title = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Title 1", exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const shadowItem = (tool: FrameLocator) =>
	tool.getByRole("menuitemcheckbox", { name: "Text Shadow", exact: true });

/** Opens deck.pptx, whose first slide's title is Quarterly review. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(title(tool)).toHaveText("Quarterly review");
}

test("highlights the title and takes the highlight away from the Format menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Format").click();
	await expect(item(tool, "Text Highlight Colour")).toBeDisabled();
	await page.keyboard.press("Escape");

	await title(tool).locator("p").click();
	await page.keyboard.press("Escape");
	await button(tool, "Format").click();
	await item(tool, "Text Highlight Colour").click();
	await expectAccessible(page);
	await item(tool, "Turquoise").click();
	const run = title(tool).locator("p span").first();
	await expect(run).toHaveCSS("background-color", "rgb(0, 255, 255)");
	await button(tool, "Format").click();
	await item(tool, "Text Highlight Colour").click();
	await item(tool, "No Colour").click();
	await expect(run).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("switches the title's shadow on and off", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await title(tool).locator("p").click();
	await page.keyboard.press("Escape");
	const run = title(tool).locator("p span").first();
	const openText = async () => {
		await button(tool, "Format").click();
		await item(tool, "Text").click();
	};
	await openText();
	await expect(shadowItem(tool)).toHaveAttribute("aria-checked", "false");
	await shadowItem(tool).click();
	await expect(run).not.toHaveCSS("text-shadow", "none");
	await openText();
	await expect(shadowItem(tool)).toHaveAttribute("aria-checked", "true");
	await shadowItem(tool).click();
	await expect(run).toHaveCSS("text-shadow", "none");
});
