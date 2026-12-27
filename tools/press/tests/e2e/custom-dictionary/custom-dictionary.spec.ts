import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator, name: string) => tool.getByRole("dialog", { name });

async function chooseSpelling(
	tool: FrameLocator,
	name: string,
	role: "menuitem" | "menuitemcheckbox",
) {
	await tool.getByRole("button", { name: "Review", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Spelling", exact: true }).click();
	await tool.getByRole(role, { name, exact: true }).click();
}

test("adds words and deletes them in the Custom Dictionary dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await chooseSpelling(tool, "Custom Dictionary", "menuitem");
	const words = dialog(tool, "Custom Dictionary");
	const word = words.getByRole("textbox", { name: "Word" });
	await expect(word).toBeFocused();
	await expect(words.getByRole("button", { name: "Add" })).toBeDisabled();
	await expect(words.getByRole("button", { name: "Delete" })).toBeDisabled();
	await expectAccessible(page);
	await word.fill("good word");
	await page.keyboard.press("Enter");
	await expect(words.getByRole("alert")).toContainText("cannot be empty or hold a space");
	await word.fill("elefant");
	await words.getByRole("button", { name: "Add" }).click();
	await expect(word).toHaveValue("");
	await expect(word).toBeFocused();
	await word.fill("alfabet");
	await page.keyboard.press("Enter");
	const options = words.getByRole("listbox", { name: "Dictionary" }).getByRole("option");
	await expect(options).toHaveText(["alfabet", "elefant"]);
	await options.first().click();
	await expectAccessible(page);
	await words.getByRole("button", { name: "Delete" }).click();
	await expect(options).toHaveText(["elefant"]);
	await words.getByRole("button", { name: "Close" }).click();
	await expect(words).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("asks before it rechecks the document, and hides its errors from the menu and the status bar", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await chooseSpelling(tool, "Recheck Document", "menuitem");
	const question = dialog(tool, "Recheck Document");
	await expect(question).toContainText("Do you want to continue?");
	await expectAccessible(page);
	await question.getByRole("button", { name: "Yes" }).click();
	await expect(question).toBeHidden();

	await chooseSpelling(tool, "Hide Spelling Errors", "menuitemcheckbox");
	const button = tool.getByRole("button", { name: "Spelling", exact: true });
	await button.click({ button: "right" });
	const hide = tool.getByRole("menuitemcheckbox", { name: "Hide Spelling Errors" });
	await expect(hide).toHaveAttribute("aria-checked", "true");
	await expectAccessible(page);
	await hide.click();
	await expect(pages(tool)).toBeFocused();
	await button.click({ button: "right" });
	await expect(hide).toHaveAttribute("aria-checked", "false");
});
