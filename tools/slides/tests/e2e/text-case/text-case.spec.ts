import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

/** Opens deck.pptx, whose first slide's title is Quarterly review. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(object(tool, "Title 1")).toHaveText("Quarterly review");
}

async function changeCase(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Change Case").click();
	await item(tool, name).click();
}

test("changes the case of the selected object's text from the Format menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Format").click();
	await expect(item(tool, "Change Case")).toBeDisabled();
	await expect(item(tool, "Clear All Formatting")).toBeDisabled();
	await page.keyboard.press("Escape");

	const title = object(tool, "Title 1");
	await title.locator("p").click();
	await page.keyboard.press("Escape");
	await button(tool, "Format").click();
	await item(tool, "Change Case").click();
	await expectAccessible(page);
	await item(tool, "UPPERCASE").click();
	await expect(title).toHaveText("QUARTERLY REVIEW");
	await changeCase(tool, "lowercase");
	await expect(title).toHaveText("quarterly review");
	await changeCase(tool, "Capitalise Each Word");
	await expect(title).toHaveText("Quarterly Review");
	await changeCase(tool, "tOGGLE cASE");
	await expect(title).toHaveText("qUARTERLY rEVIEW");
	await changeCase(tool, "Sentence case.");
	await expect(title).toHaveText("Quarterly review");
});

test("cycles the case and clears formatting with keys while text is edited", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const title = object(tool, "Title 1");
	await title.locator("p").click();
	await page.keyboard.press("ControlOrMeta+a");
	for (const text of ["quarterly review", "QUARTERLY REVIEW", "Quarterly review"]) {
		await page.keyboard.press("Shift+F3");
		await expect(title).toHaveText(text);
	}
	await page.keyboard.press("ControlOrMeta+b");
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("Control+Space");
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "false");
	await expect(title).toHaveText("Quarterly review");
});
