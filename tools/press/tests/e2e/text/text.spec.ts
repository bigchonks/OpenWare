import { expect, test } from "@openware/e2e";

test("types, deletes, undoes and redoes with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const pages = tool.getByRole("textbox", { name: "Document" });
	const line = (text: string) => pages.getByText(text, { exact: true });
	await expect(pages).toBeFocused();
	await page.keyboard.type("One two");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Three");
	await expect(line("Three")).toBeVisible();
	await page.keyboard.press("ControlOrMeta+Backspace");
	await expect(line("Three")).toHaveCount(0);

	await page.keyboard.press("ControlOrMeta+z");
	await expect(line("Three")).toBeVisible();
	const redo = tool.getByRole("button", { name: "Redo", exact: true });
	await redo.click();
	await expect(line("Three")).toHaveCount(0);
	await expect(redo).toHaveAccessibleDescription("Repeat Delete (Ctrl+Y)");
	await expect(pages).toBeFocused();

	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Undo Delete", exact: true }).click();
	await expect(line("Three")).toBeVisible();
});

test("cuts, copies and pastes from the menu of the text and with the keys", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	const pages = tool.getByRole("textbox", { name: "Document" });
	const line = (text: string) => pages.getByText(text, { exact: true });
	await expect(pages).toBeFocused();
	await page.keyboard.type("Plan");
	await line("Plan").click({ button: "right" });
	const menu = tool.getByRole("menu", { name: "Text" });
	await expect(menu.getByRole("menuitem", { name: "Copy", exact: true })).toBeDisabled();
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();

	await line("Plan").dblclick();
	await line("Plan").click({ button: "right" });
	await menu.getByRole("menuitem", { name: "Cut", exact: true }).click();
	await expect(line("Plan")).toHaveCount(0);
	await pages.click({ button: "right", position: { x: 300, y: 200 } });
	await menu.getByRole("menuitem", { name: "Paste", exact: true }).click();
	await expect(line("Plan")).toBeVisible();

	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.press("ControlOrMeta+c");
	await page.keyboard.press("End");
	await page.keyboard.press("ControlOrMeta+v");
	await expect(pages).toContainText("PlanPlan");
});

test("changes nothing while Viewing", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const pages = tool.getByRole("textbox", { name: "Document" });
	await expect(pages).toBeFocused();
	await page.keyboard.type("Kept");
	await tool.getByRole("combobox", { name: "Mode" }).selectOption("Viewing");
	await expect(pages).toHaveAttribute("aria-readonly", "true");
	await pages.focus();
	await page.keyboard.type(" more");
	await page.keyboard.press("Backspace");
	await expect(pages.getByText("Kept", { exact: true })).toBeVisible();
});
