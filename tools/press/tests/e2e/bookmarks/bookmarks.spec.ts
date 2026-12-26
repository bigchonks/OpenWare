import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Bookmark", exact: true });
const field = (tool: FrameLocator) => dialog(tool).getByRole("textbox", { name: "Bookmark name" });
const button = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("button", { name, exact: true });
const option = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("option", { name, exact: true });

test("names selected text, lists the names, goes to one and deletes it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Alpha Beta");
	await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Bookmark", exact: true }).click();
	await expect(field(tool)).toBeFocused();
	for (const name of ["Add", "Delete", "Go To"]) await expect(button(tool, name)).toBeDisabled();
	await field(tool).fill("2nd");
	await button(tool, "Add").click();
	await expect(tool.getByRole("alert")).toContainText("A bookmark name starts with a letter");
	await expectAccessible(page);
	await field(tool).fill("Zebra");
	await page.keyboard.press("Enter");
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();

	await page.keyboard.press("End");
	await page.keyboard.press("ControlOrMeta+Shift+F5");
	await field(tool).fill("Apple");
	await button(tool, "Add").click();
	await expect(dialog(tool)).toBeHidden();

	await page.keyboard.press("ControlOrMeta+Shift+F5");
	const options = dialog(tool).getByRole("option");
	await expect(options).toHaveText(["Apple", "Zebra"]);
	await dialog(tool).getByRole("radio", { name: "Location" }).check();
	await expect(options).toHaveText(["Zebra", "Apple"]);
	await option(tool, "Apple").click();
	await expect(field(tool)).toHaveValue("Apple");
	await expectAccessible(page);
	await button(tool, "Delete").click();
	await expect(options).toHaveText(["Zebra"]);
	await expect(field(tool)).toBeFocused();
	await option(tool, "Zebra").dblclick();
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Gamma");
	await expect(pages(tool)).toContainText("Alpha Gamma");
});
