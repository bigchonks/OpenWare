import { expect, test } from "@openware/e2e";

test("saves a new document under the name of its first text, as a document or template", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(tool.getByRole("textbox", { name: "Document" })).toBeFocused();
	await page.keyboard.type("Launch plan");
	await tool.getByRole("button", { name: "Save", exact: true }).click();

	const dialog = tool.getByRole("dialog", { name: "Save As" });
	const name = dialog.getByRole("textbox", { name: "File name" });
	await expect(name).toHaveValue("Launch plan");
	await expect(name).toBeFocused();
	await expect(dialog.getByRole("combobox", { name: "Save as type" })).toHaveValue("docx");

	await name.fill("a/b");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	await expect(tool.getByRole("alert")).toHaveText(
		'A file name cannot contain \\ / : * ? " < > or |.',
	);

	const template = page.waitForEvent("download");
	await name.fill("Plan");
	await dialog.getByRole("combobox", { name: "Save as type" }).selectOption("dotx");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	const saved = await template;
	expect(saved.suggestedFilename()).toBe("Plan.dotx");
	await expect(dialog).toBeHidden();

	const again = page.waitForEvent("download");
	await page.keyboard.press("ControlOrMeta+s");
	expect((await again).suggestedFilename()).toBe("Plan.dotx");
});

test("leaves the document unsaved when Save As is cancelled", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(tool.getByRole("textbox", { name: "Document" })).toBeFocused();
	await page.keyboard.press("F12");
	const dialog = tool.getByRole("dialog", { name: "Save As" });
	await expect(dialog.getByRole("textbox", { name: "File name" })).toHaveValue("Document1");
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(tool.getByText("Document1", { exact: true })).toBeVisible();
});
