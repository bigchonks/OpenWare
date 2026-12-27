import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "New Document" });
const templates = (tool: FrameLocator) => dialog(tool).getByRole("listbox", { name: "Templates" });
const template = (tool: FrameLocator, name: string) =>
	templates(tool).getByRole("option", { name, exact: true });

async function openTemplates(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "New from Template", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

test("starts a document from a built-in template", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openTemplates(tool);
	await expect(templates(tool).getByRole("option")).toHaveText([
		/Letter$/,
		/Report$/,
		/CV$/,
		/Memo$/,
		/Agenda$/,
		/Minutes$/,
		/Invoice$/,
		/Newsletter$/,
	]);
	await expect(template(tool, "Letter")).toHaveAttribute("aria-selected", "true");
	await expect(template(tool, "Letter")).toBeFocused();
	await expect(templates(tool).locator(".template-grid__sheet")).toHaveCount(8);
	await expectAccessible(page);
	await page.keyboard.press("ArrowRight");
	await expect(template(tool, "Report")).toHaveAttribute("aria-selected", "true");
	await dialog(tool).getByRole("button", { name: "Create" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toContainText("[Report title]");
	await expect(pages(tool)).toBeFocused();

	await openTemplates(tool);
	await expect(template(tool, "Letter")).toHaveAttribute("aria-selected", "true");
	await template(tool, "Invoice").dblclick();
	await expect(pages(tool)).toContainText("Payment is due within 30 days.");
	await expect(tool.getByText("Document2", { exact: true })).toBeVisible();
});

test("asks to save changes first, and Browse starts from a file", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Draft");
	await expect(pages(tool)).toContainText("Draft");
	await openTemplates(tool);
	const question = tool.getByRole("dialog", { name: "Save changes?" });
	await page.keyboard.press("Enter");
	await expect(question).toBeVisible();
	await question.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog(tool)).toBeVisible();
	await expect(pages(tool)).toContainText("Draft");

	const browse = async (name: string) => {
		const chooser = page.waitForEvent("filechooser");
		await dialog(tool).getByRole("button", { name: "Browse" }).click();
		await (await chooser).setFiles(fixtureFile("press", name));
	};
	await browse("broken.docx");
	await expect(dialog(tool).getByRole("alert")).toContainText("Press cannot open broken.docx.");
	await browse("template.dotx");
	await question.getByRole("button", { name: "Don't Save" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toContainText("Dear customer,");
	await expect(tool.getByText("Document1", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
});
