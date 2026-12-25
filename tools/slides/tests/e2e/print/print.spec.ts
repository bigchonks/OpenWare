import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Print" });
const field = (tool: FrameLocator, name: string) => dialog(tool).getByRole("combobox", { name });
const page1 = (tool: FrameLocator, name: string) => dialog(tool).getByRole("img", { name });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
}

test("previews the pages that the settings give", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await tool.getByRole("listbox", { name: "Slides" }).getByRole("option").first().click();
	await page.keyboard.press("Control+p");
	await expect(field(tool, "Slides to print")).toBeFocused();
	await expect(page1(tool, "Page 1 of 3")).toBeVisible();
	await expect(dialog(tool).getByRole("button", { name: "Previous Page" })).toBeDisabled();
	await dialog(tool).getByRole("button", { name: "Next Page" }).click();
	await expect(page1(tool, "Page 2 of 3")).toBeVisible();

	const numbers = dialog(tool).getByRole("textbox", { name: "Slide numbers" });
	await numbers.fill("9");
	await expect(field(tool, "Slides to print")).toHaveValue("custom");
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"Type slide numbers from 1 to 3, such as 1, 3 or 5-12.",
	);
	await numbers.fill("2-3");
	await expect(dialog(tool).getByRole("alert")).toBeHidden();
	await expect(page1(tool, "Page 2 of 2")).toBeVisible();

	await expectAccessible(page);

	const vertical = dialog(tool).getByRole("radio", { name: "Vertical" });
	await expect(vertical).toBeDisabled();
	await field(tool, "Slides per page").selectOption("4");
	await expect(field(tool, "Print layout")).toHaveValue("handouts");
	await expect(vertical).toBeEnabled();
	await expect(page1(tool, "Page 1 of 1")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});

test("hands the pages to Openware and closes", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Print", exact: true }).click();
	await field(tool, "Colour").selectOption("Greyscale");
	await field(tool, "Scale to paper size").selectOption("A4");
	await dialog(tool).getByRole("button", { name: "Print", exact: true }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(tool.getByRole("alert")).toBeHidden();
});
