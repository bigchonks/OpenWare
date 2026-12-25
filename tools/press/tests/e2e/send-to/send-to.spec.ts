import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const documentBox = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });

async function openReport(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("press", "report.docx"));
	await expect(documentBox(tool)).toContainText("Quarterly report");
}

async function openMenu(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Send To", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "Document", exact: true })).toBeVisible();
}

/** Expects Openware to have got a file, which it names as it asks for an app or tells that none opens it. */
async function expectHandedOver(page: Page, file: string): Promise<void> {
	await expect(page.getByText(file).first()).toBeVisible();
}

test("hands a PDF of the document to Openware", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await openMenu(tool);
	await expectAccessible(page);
	await tool.getByRole("menuitem", { name: "PDF", exact: true }).click();
	await expectHandedOver(page, "report.pdf");
	await expect(tool.getByRole("alert")).toHaveCount(0);
});

test("hands a document never saved to Openware, from the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await documentBox(tool).focus();
	await page.keyboard.type("Plan");
	await expect(documentBox(tool)).toContainText("Plan");
	await tool.getByRole("button", { name: "File", exact: true }).press("Enter");
	await tool.getByRole("menuitem", { name: "Send To", exact: true }).press("ArrowRight");
	await expect(tool.getByRole("menuitem", { name: "Document", exact: true })).toBeFocused();
	await page.keyboard.press("Enter");
	await expectHandedOver(page, "Document1.docx");
	await expect(tool.getByText("Document1", { exact: true })).toBeVisible();
});
