import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
}

async function openSendTo(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Send To", exact: true }).click();
}

test("offers the presentation and a PDF, which needs slides", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const pdf = tool.getByRole("menuitem", { name: "PDF", exact: true }).first();
	await openSendTo(tool);
	await expect(tool.getByRole("menuitem", { name: "Presentation", exact: true })).toBeEnabled();
	await expect(pdf).toBeEnabled();
	await expectAccessible(page);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await tool.getByRole("listbox", { name: "Slides" }).getByRole("option").first().click();
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Delete");
	await expect(tool.getByRole("listbox", { name: "Slides" }).getByRole("option")).toHaveCount(0);
	await openSendTo(tool);
	await expect(tool.getByRole("menuitem", { name: "Presentation", exact: true })).toBeEnabled();
	await expect(pdf).toBeDisabled();
});

test("makes the PDF and closes its progress dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openSendTo(tool);
	await tool.getByRole("menuitem", { name: "PDF", exact: true }).first().click();
	await expect(tool.getByRole("dialog", { name: "Send PDF" })).toBeHidden();
	await expect(tool.getByRole("alert")).toBeHidden();
});
