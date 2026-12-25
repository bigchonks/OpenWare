import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Export to PDF" });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Export", exact: true }).click();
	await tool.getByRole("menuitem", { name: "PDF", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

test("exports the slides that the dialog asks for as a PDF", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openDialog(tool);
	const name = dialog(tool).getByRole("textbox", { name: "File name" });
	await expect(name).toHaveValue("deck.pdf");
	await expect(name).toBeFocused();
	await expect(dialog(tool).getByRole("radio", { name: "All" })).toBeChecked();
	await expect(
		dialog(tool).getByRole("checkbox", { name: "Include hidden slides" }),
	).toBeDisabled();

	await dialog(tool).getByRole("spinbutton", { name: "To" }).fill("9");
	await expect(dialog(tool).getByRole("radio", { name: "Slides" })).toBeChecked();
	await dialog(tool).getByRole("button", { name: "Export" }).click();
	await expect(dialog(tool).getByRole("alert")).toBeVisible();

	await dialog(tool).getByRole("spinbutton", { name: "To" }).fill("2");
	const download = page.waitForEvent("download");
	await dialog(tool).getByRole("button", { name: "Export" }).click();
	const file = await download;
	expect(file.suggestedFilename()).toBe("deck.pdf");
	await expect(dialog(tool)).toBeHidden();
});

test("lays handouts out only when they are chosen", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openDialog(tool);
	const count = dialog(tool).getByRole("combobox", { name: "Slides per page" });
	const vertical = dialog(tool).getByRole("radio", { name: "Vertical" });
	await expect(count).toBeDisabled();
	await dialog(tool).getByRole("combobox", { name: "Publish what" }).selectOption("Handouts");
	await expect(count).toHaveValue("6");
	await vertical.check();
	await count.selectOption("3");
	await expect(vertical).toBeDisabled();
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});
